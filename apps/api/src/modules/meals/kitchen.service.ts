import { Injectable, NotFoundException } from '@nestjs/common';
import {
  delivery_patch_schema,
  iso_date_schema,
  meal_type_schema,
} from '@messmate/shared/schemas/p2';
import { z } from 'zod';
import { run_in_tenant_tx } from '../../common/guards/membership.guard';
import { new_uuidv7 } from '../../common/security/crypto.util';
import { parse_zod } from '../../common/validation/zod.util';
import { PrismaService } from '../../database/prisma.service';
import { ClockService, parse_iso_date_utc } from './meals.service';

const kitchen_query_schema = z.object({
  property_id: z.string().uuid(),
  date: iso_date_schema,
  meal_type: meal_type_schema,
});

@Injectable()
export class KitchenService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: ClockService,
  ) {}

  async get_kitchen_counts(business_id: string, actor_user_id: string, raw_query: unknown) {
    const query = parse_zod(kitchen_query_schema, raw_query);
    const meal_date = parse_iso_date_utc(query.date);

    return run_in_tenant_tx(this.prisma, { business_id, user_id: actor_user_id }, async (tx) => {
      const property = await tx.property.findFirst({
        where: { id: query.property_id, business_id },
      });
      if (!property) {
        throw new NotFoundException({
          code: 'PROPERTY_NOT_FOUND',
          message: 'Property not found.',
        });
      }

      const closure = await tx.mealClosure.findUnique({
        where: {
          property_id_closed_on_meal_type: {
            property_id: query.property_id,
            closed_on: meal_date,
            meal_type: query.meal_type,
          },
        },
      });
      if (closure) {
        return { regular: 0, skipped: 0, extra: 0, total: 0 };
      }

      const subscriptions = await tx.planSubscription.findMany({
        where: {
          business_id,
          starts_on: { lte: meal_date },
          OR: [{ ends_on: null }, { ends_on: { gte: meal_date } }],
          meal_types: { has: query.meal_type },
          membership: {
            property_id: query.property_id,
            status: { in: ['active', 'on_notice'] },
          },
        },
        select: { membership_id: true },
      });

      const active_ids = [...new Set(subscriptions.map((s) => s.membership_id))];
      const regular = active_ids.length;

      const skipped =
        regular === 0
          ? 0
          : await tx.mealSkip.count({
              where: {
                property_id: query.property_id,
                meal_date,
                meal_type: query.meal_type,
                cancelled_at: null,
                membership_id: { in: active_ids },
              },
            });

      const extra_agg = await tx.extraOrder.aggregate({
        where: {
          property_id: query.property_id,
          meal_date,
          meal_type: query.meal_type,
          cancelled_at: null,
        },
        _sum: { quantity: true },
      });
      const extra = extra_agg._sum.quantity ?? 0;

      return {
        regular,
        skipped,
        extra,
        total: Math.max(0, regular - skipped + extra),
      };
    });
  }

  async ensure_deliveries(
    business_id: string,
    property_id: string,
    date_str: string,
    meal_type: string,
  ): Promise<number> {
    const meal_date = parse_iso_date_utc(date_str);

    return run_in_tenant_tx(this.prisma, { business_id, is_admin: true }, async (tx) => {
      const closure = await tx.mealClosure.findUnique({
        where: {
          property_id_closed_on_meal_type: {
            property_id,
            closed_on: meal_date,
            meal_type,
          },
        },
      });
      if (closure) {
        return 0;
      }

      const subs = await tx.planSubscription.findMany({
        where: {
          business_id,
          starts_on: { lte: meal_date },
          OR: [{ ends_on: null }, { ends_on: { gte: meal_date } }],
          meal_types: { has: meal_type },
          membership: {
            property_id,
            status: { in: ['active', 'on_notice'] },
            delivery_address: { not: null },
          },
        },
        include: {
          membership: {
            select: { id: true, delivery_address: true },
          },
        },
      });

      const skipped_rows = await tx.mealSkip.findMany({
        where: {
          property_id,
          meal_date,
          meal_type,
          cancelled_at: null,
        },
        select: { membership_id: true },
      });
      const skipped_set = new Set(skipped_rows.map((s) => s.membership_id));

      let created_count = 0;
      for (const sub of subs) {
        const addr = sub.membership.delivery_address?.trim();
        if (!addr || skipped_set.has(sub.membership_id)) {
          continue;
        }
        const existing = await tx.delivery.findUnique({
          where: {
            membership_id_meal_date_meal_type: {
              membership_id: sub.membership_id,
              meal_date,
              meal_type,
            },
          },
        });
        if (!existing) {
          await tx.delivery.create({
            data: {
              id: new_uuidv7(),
              business_id,
              property_id,
              membership_id: sub.membership_id,
              meal_date,
              meal_type,
              delivery_address: addr,
            },
          });
          created_count += 1;
        }
      }
      return created_count;
    });
  }

  async list_deliveries(business_id: string, actor_user_id: string, raw_query: unknown) {
    const query = parse_zod(kitchen_query_schema, raw_query);
    await this.ensure_deliveries(business_id, query.property_id, query.date, query.meal_type);
    const meal_date = parse_iso_date_utc(query.date);

    return run_in_tenant_tx(this.prisma, { business_id, user_id: actor_user_id }, async (tx) => {
      const rows = await tx.delivery.findMany({
        where: {
          business_id,
          property_id: query.property_id,
          meal_date,
          meal_type: query.meal_type,
        },
        include: {
          membership: {
            include: {
              user: { select: { full_name: true } },
            },
          },
        },
        orderBy: { created_at: 'asc' },
      });

      // Never expose money fields to staff
      return rows.map((row) => ({
        id: row.id,
        membership_id: row.membership_id,
        member_name: row.membership.user.full_name,
        delivery_address: row.delivery_address,
        delivered: row.delivered,
        delivered_at: row.delivered_at,
      }));
    });
  }

  async mark_delivered(
    business_id: string,
    delivery_id: string,
    actor_user_id: string,
    raw_body: unknown,
  ) {
    parse_zod(delivery_patch_schema, raw_body);
    const now = this.clock.now();

    return run_in_tenant_tx(this.prisma, { business_id, user_id: actor_user_id }, async (tx) => {
      const existing = await tx.delivery.findFirst({
        where: { id: delivery_id, business_id },
      });
      if (!existing) {
        throw new NotFoundException({
          code: 'DELIVERY_NOT_FOUND',
          message: 'Delivery record not found.',
        });
      }

      if (existing.delivered) {
        return existing;
      }

      return tx.delivery.update({
        where: { id: existing.id },
        data: {
          delivered: true,
          delivered_at: now,
          delivered_by: actor_user_id,
        },
      });
    });
  }
}
