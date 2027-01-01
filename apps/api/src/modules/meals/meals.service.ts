import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  extra_order_create_schema,
  iso_date_schema,
  meal_closure_create_schema,
  meal_cutoff_put_schema,
  meal_plan_create_schema,
  meal_skip_create_schema,
  meal_type_schema,
  menu_put_schema,
  plan_subscription_create_schema,
  type MealType,
} from '@messmate/shared/schemas/p2';
import { z } from 'zod';
import { write_audit } from '../../common/audit/audit.service';
import { run_in_tenant_tx } from '../../common/guards/membership.guard';
import { new_uuidv7 } from '../../common/security/crypto.util';
import { parse_zod } from '../../common/validation/zod.util';
import { PrismaService } from '../../database/prisma.service';

export abstract class ClockService {
  abstract now(): Date;
}

@Injectable()
export class SystemClockService extends ClockService {
  now(): Date {
    return new Date();
  }
}

const IST_OFFSET_MS = 330 * 60 * 1000;

export function parse_iso_date_utc(date_str: string): Date {
  const parts = date_str.split('-');
  const y = Number(parts[0]);
  const m = Number(parts[1]);
  const d = Number(parts[2]);
  return new Date(Date.UTC(y, m - 1, d));
}

export function format_iso_date_utc(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function compute_cutoff_at_utc(
  meal_date_str: string,
  cutoff_time: string = '00:00',
  day_offset: number = 0,
): Date {
  const date_parts = meal_date_str.split('-');
  const y = Number(date_parts[0]);
  const m = Number(date_parts[1]);
  const d = Number(date_parts[2]);
  const time_parts = cutoff_time.split(':');
  const hh = Number(time_parts[0]);
  const mm = Number(time_parts[1]);
  const utc_ms = Date.UTC(y, m - 1, d + day_offset, hh, mm, 0, 0) - IST_OFFSET_MS;
  return new Date(utc_ms);
}

export function list_date_range(from_str: string, to_str: string): string[] {
  const start = parse_iso_date_utc(from_str).getTime();
  const end = parse_iso_date_utc(to_str).getTime();
  if (end < start) {
    return [];
  }
  const days = Math.min(Math.floor((end - start) / 86_400_000) + 1, 62);
  const out: string[] = [];
  for (let i = 0; i < days; i += 1) {
    out.push(format_iso_date_utc(new Date(start + i * 86_400_000)));
  }
  return out;
}

const date_range_query_schema = z.object({
  from: iso_date_schema,
  to: iso_date_schema,
});

@Injectable()
export class MealsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: ClockService,
  ) {}

  async list_meal_plans(business_id: string, actor_user_id: string) {
    return run_in_tenant_tx(this.prisma, { business_id, user_id: actor_user_id }, (tx) =>
      tx.mealPlan.findMany({
        where: { business_id },
        orderBy: { created_at: 'desc' },
      }),
    );
  }

  async create_meal_plan(business_id: string, actor_user_id: string, raw_body: unknown) {
    const body = parse_zod(meal_plan_create_schema, raw_body);
    return run_in_tenant_tx(this.prisma, { business_id, user_id: actor_user_id }, async (tx) => {
      const plan = await tx.mealPlan.create({
        data: {
          id: new_uuidv7(),
          business_id,
          name: body.name,
          meal_types: [...new Set(body.meal_types)],
          monthly_price_paise: body.monthly_price_paise,
          skip_credit_paise: body.skip_credit_paise,
          min_skip_days: body.min_skip_days,
          extra_price_paise: body.extra_price_paise,
        },
      });
      await write_audit(tx, {
        actor_id: actor_user_id,
        business_id,
        action: 'meal_plan.create',
        entity_type: 'meal_plan',
        entity_id: plan.id,
        changes: { name: plan.name, monthly_price_paise: plan.monthly_price_paise },
      });
      return plan;
    });
  }

  async create_plan_subscription(business_id: string, actor_user_id: string, raw_body: unknown) {
    const body = parse_zod(plan_subscription_create_schema, raw_body);
    return run_in_tenant_tx(this.prisma, { business_id, user_id: actor_user_id }, async (tx) => {
      const membership = await tx.membership.findFirst({
        where: { id: body.membership_id, business_id },
      });
      if (!membership) {
        throw new NotFoundException({
          code: 'MEMBERSHIP_NOT_FOUND',
          message: 'Membership not found.',
        });
      }
      const plan = await tx.mealPlan.findFirst({
        where: { id: body.meal_plan_id, business_id },
      });
      if (!plan) {
        throw new NotFoundException({
          code: 'MEAL_PLAN_NOT_FOUND',
          message: 'Meal plan not found.',
        });
      }

      const sub = await tx.planSubscription.create({
        data: {
          id: new_uuidv7(),
          business_id,
          membership_id: membership.id,
          meal_plan_id: plan.id,
          starts_on: parse_iso_date_utc(body.starts_on),
          meal_types: plan.meal_types,
          monthly_price_paise: plan.monthly_price_paise,
          skip_credit_paise: plan.skip_credit_paise,
          min_skip_days: plan.min_skip_days,
          extra_price_paise: plan.extra_price_paise,
        },
      });
      await write_audit(tx, {
        actor_id: actor_user_id,
        business_id,
        action: 'plan_subscription.create',
        entity_type: 'plan_subscription',
        entity_id: sub.id,
        changes: { membership_id: membership.id, meal_plan_id: plan.id },
      });
      return sub;
    });
  }

  async put_meal_cutoffs(
    business_id: string,
    property_id: string,
    actor_user_id: string,
    raw_body: unknown,
  ) {
    const body = parse_zod(meal_cutoff_put_schema, raw_body);
    return run_in_tenant_tx(this.prisma, { business_id, user_id: actor_user_id }, async (tx) => {
      const property = await tx.property.findFirst({
        where: { id: property_id, business_id },
      });
      if (!property) {
        throw new NotFoundException({
          code: 'PROPERTY_NOT_FOUND',
          message: 'Property not found.',
        });
      }

      const results = [];
      for (const item of body.cutoffs) {
        const row = await tx.mealCutoff.upsert({
          where: {
            property_id_meal_type: {
              property_id,
              meal_type: item.meal_type,
            },
          },
          update: {
            cutoff_time: item.cutoff_time,
            day_offset: item.day_offset,
          },
          create: {
            id: new_uuidv7(),
            business_id,
            property_id,
            meal_type: item.meal_type,
            cutoff_time: item.cutoff_time,
            day_offset: item.day_offset,
          },
        });
        results.push(row);
      }
      return results;
    });
  }

  async get_menus(
    business_id: string,
    property_id: string,
    actor_user_id: string,
    raw_query: unknown,
  ) {
    const query = parse_zod(date_range_query_schema, raw_query);
    return run_in_tenant_tx(this.prisma, { business_id, user_id: actor_user_id }, async (tx) => {
      const property = await tx.property.findFirst({
        where: { id: property_id, business_id },
      });
      if (!property) {
        throw new NotFoundException({
          code: 'PROPERTY_NOT_FOUND',
          message: 'Property not found.',
        });
      }
      return tx.menu.findMany({
        where: {
          business_id,
          property_id,
          menu_date: {
            gte: parse_iso_date_utc(query.from),
            lte: parse_iso_date_utc(query.to),
          },
        },
        orderBy: [{ menu_date: 'asc' }, { meal_type: 'asc' }],
      });
    });
  }

  async put_menu(
    business_id: string,
    property_id: string,
    actor_user_id: string,
    raw_body: unknown,
  ) {
    const body = parse_zod(menu_put_schema, raw_body);
    return run_in_tenant_tx(this.prisma, { business_id, user_id: actor_user_id }, async (tx) => {
      const property = await tx.property.findFirst({
        where: { id: property_id, business_id },
      });
      if (!property) {
        throw new NotFoundException({
          code: 'PROPERTY_NOT_FOUND',
          message: 'Property not found.',
        });
      }
      return tx.menu.upsert({
        where: {
          property_id_menu_date_meal_type: {
            property_id,
            menu_date: parse_iso_date_utc(body.menu_date),
            meal_type: body.meal_type,
          },
        },
        update: { items: body.items },
        create: {
          id: new_uuidv7(),
          business_id,
          property_id,
          menu_date: parse_iso_date_utc(body.menu_date),
          meal_type: body.meal_type,
          items: body.items,
        },
      });
    });
  }

  async create_meal_closure(business_id: string, actor_user_id: string, raw_body: unknown) {
    const body = parse_zod(meal_closure_create_schema, raw_body);
    return run_in_tenant_tx(this.prisma, { business_id, user_id: actor_user_id }, async (tx) => {
      const property = await tx.property.findFirst({
        where: { id: body.property_id, business_id },
      });
      if (!property) {
        throw new NotFoundException({
          code: 'PROPERTY_NOT_FOUND',
          message: 'Property not found.',
        });
      }

      const closed_on = parse_iso_date_utc(body.closed_on);
      const closure = await tx.mealClosure.upsert({
        where: {
          property_id_closed_on_meal_type: {
            property_id: body.property_id,
            closed_on,
            meal_type: body.meal_type,
          },
        },
        update: { reason: body.reason ?? null },
        create: {
          id: new_uuidv7(),
          business_id,
          property_id: body.property_id,
          closed_on,
          meal_type: body.meal_type,
          reason: body.reason ?? null,
        },
      });

      await tx.outboxEvent.create({
        data: {
          id: new_uuidv7(),
          business_id,
          event_type: 'meal.closed',
          payload: {
            property_id: body.property_id,
            closed_on: body.closed_on,
            meal_type: body.meal_type,
            reason: body.reason ?? null,
          },
        },
      });

      await write_audit(tx, {
        actor_id: actor_user_id,
        business_id,
        action: 'meal.closure',
        entity_type: 'meal_closure',
        entity_id: closure.id,
        changes: { closed_on: body.closed_on, meal_type: body.meal_type },
      });
      return closure;
    });
  }

  private async load_member_context(membership_id: string, user_id: string) {
    const membership = await this.prisma.membership.findUnique({
      where: { id: membership_id },
    });
    if (!membership || membership.user_id !== user_id) {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: 'You can only manage meals for your own membership.',
      });
    }
    if (!membership.property_id || !['active', 'on_notice'].includes(membership.status)) {
      throw new ForbiddenException({
        code: 'MEMBERSHIP_INACTIVE',
        message: 'An active property membership is required.',
      });
    }
    return {
      membership,
      property_id: membership.property_id,
    };
  }

  async get_member_meals(membership_id: string, user_id: string, raw_query: unknown) {
    const query = parse_zod(date_range_query_schema, raw_query);
    const { membership, property_id } = await this.load_member_context(membership_id, user_id);
    const dates = list_date_range(query.from, query.to);
    const from_date = parse_iso_date_utc(query.from);
    const to_date = parse_iso_date_utc(query.to);

    return run_in_tenant_tx(
      this.prisma,
      { business_id: membership.business_id, user_id },
      async (tx) => {
        const [subscription, cutoffs, menus, skips, closures, extras] = await Promise.all([
          tx.planSubscription.findFirst({
            where: { membership_id, ends_on: null },
            orderBy: { starts_on: 'desc' },
          }),
          tx.mealCutoff.findMany({ where: { property_id } }),
          tx.menu.findMany({
            where: { property_id, menu_date: { gte: from_date, lte: to_date } },
          }),
          tx.mealSkip.findMany({
            where: {
              membership_id,
              meal_date: { gte: from_date, lte: to_date },
              cancelled_at: null,
            },
          }),
          tx.mealClosure.findMany({
            where: { property_id, closed_on: { gte: from_date, lte: to_date } },
          }),
          tx.extraOrder.findMany({
            where: {
              membership_id,
              meal_date: { gte: from_date, lte: to_date },
              cancelled_at: null,
            },
          }),
        ]);

        const cutoff_map = new Map(cutoffs.map((c) => [c.meal_type, c]));
        const menu_map = new Map(
          menus.map((m) => [`${format_iso_date_utc(m.menu_date)}:${m.meal_type}`, m.items]),
        );
        const skip_map = new Map(
          skips.map((s) => [`${format_iso_date_utc(s.meal_date)}:${s.meal_type}`, s.id]),
        );
        const closure_set = new Set(
          closures.map((c) => `${format_iso_date_utc(c.closed_on)}:${c.meal_type}`),
        );

        const meal_types: MealType[] =
          subscription && subscription.meal_types.length > 0
            ? (subscription.meal_types as MealType[])
            : ['breakfast', 'lunch', 'dinner'];

        const rows = [];
        for (const date_str of dates) {
          for (const meal_type of meal_types) {
            const key = `${date_str}:${meal_type}`;
            const cutoff = cutoff_map.get(meal_type);
            const cutoff_at = compute_cutoff_at_utc(
              date_str,
              cutoff?.cutoff_time ?? '00:00',
              cutoff?.day_offset ?? 0,
            );
            const day_extras = extras.filter(
              (e) => format_iso_date_utc(e.meal_date) === date_str && e.meal_type === meal_type,
            );
            rows.push({
              date: date_str,
              meal_type,
              items: menu_map.get(key) ?? [],
              skip_id: skip_map.get(key) ?? null,
              cutoff_at: cutoff_at.toISOString(),
              closed: closure_set.has(key),
              extra_price_paise: subscription?.extra_price_paise ?? 0,
              extra_orders: day_extras.map((e) => ({
                id: e.id,
                quantity: e.quantity,
                unit_paise: e.unit_paise,
              })),
            });
          }
        }
        return rows;
      },
    );
  }

  async create_meal_skips(membership_id: string, user_id: string, raw_body: unknown) {
    const body = parse_zod(meal_skip_create_schema, raw_body);
    const { membership, property_id } = await this.load_member_context(membership_id, user_id);
    const now = this.clock.now();

    return run_in_tenant_tx(
      this.prisma,
      { business_id: membership.business_id, user_id },
      async (tx) => {
        const cutoffs = await tx.mealCutoff.findMany({ where: { property_id } });
        const cutoff_map = new Map(cutoffs.map((c) => [c.meal_type, c]));

        const accepted: Array<{ id: string; date: string; meal_type: string }> = [];
        const rejected: Array<{ date: string; meal_type: string; code: string }> = [];

        for (const date_str of [...new Set(body.dates)]) {
          const meal_date = parse_iso_date_utc(date_str);
          for (const meal_type of [...new Set(body.meal_types)]) {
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
              rejected.push({ date: date_str, meal_type, code: 'MEAL_CLOSED' });
              continue;
            }

            const cutoff = cutoff_map.get(meal_type);
            const cutoff_at = compute_cutoff_at_utc(
              date_str,
              cutoff?.cutoff_time ?? '00:00',
              cutoff?.day_offset ?? 0,
            );
            if (now.getTime() >= cutoff_at.getTime()) {
              rejected.push({ date: date_str, meal_type, code: 'CUTOFF_PASSED' });
              continue;
            }

            const existing = await tx.mealSkip.findUnique({
              where: {
                membership_id_meal_date_meal_type: {
                  membership_id,
                  meal_date,
                  meal_type,
                },
              },
            });

            if (existing && existing.cancelled_at === null) {
              rejected.push({ date: date_str, meal_type, code: 'ALREADY_SKIPPED' });
              continue;
            }

            const skip = existing
              ? await tx.mealSkip.update({
                  where: { id: existing.id },
                  data: { cancelled_at: null },
                })
              : await tx.mealSkip.create({
                  data: {
                    id: new_uuidv7(),
                    business_id: membership.business_id,
                    property_id,
                    membership_id,
                    meal_date,
                    meal_type,
                  },
                });

            await tx.outboxEvent.create({
              data: {
                id: new_uuidv7(),
                business_id: membership.business_id,
                event_type: 'meal.skipped',
                payload: {
                  skip_id: skip.id,
                  membership_id,
                  property_id,
                  meal_date: date_str,
                  meal_type,
                },
              },
            });

            accepted.push({ id: skip.id, date: date_str, meal_type });
          }
        }

        return { accepted, rejected };
      },
    );
  }

  async cancel_meal_skip(membership_id: string, skip_id: string, user_id: string) {
    const { membership, property_id } = await this.load_member_context(membership_id, user_id);
    const now = this.clock.now();

    return run_in_tenant_tx(
      this.prisma,
      { business_id: membership.business_id, user_id },
      async (tx) => {
        const skip = await tx.mealSkip.findFirst({
          where: { id: skip_id, membership_id, cancelled_at: null },
        });
        if (!skip) {
          throw new NotFoundException({
            code: 'SKIP_NOT_FOUND',
            message: 'Meal skip not found.',
          });
        }

        const cutoff = await tx.mealCutoff.findUnique({
          where: {
            property_id_meal_type: { property_id, meal_type: skip.meal_type },
          },
        });
        const cutoff_at = compute_cutoff_at_utc(
          format_iso_date_utc(skip.meal_date),
          cutoff?.cutoff_time ?? '00:00',
          cutoff?.day_offset ?? 0,
        );
        if (now.getTime() >= cutoff_at.getTime()) {
          throw new ConflictException({
            code: 'CUTOFF_PASSED',
            message: 'Cutoff time has passed for this meal.',
          });
        }

        return tx.mealSkip.update({
          where: { id: skip.id },
          data: { cancelled_at: now },
        });
      },
    );
  }

  async create_extra_order(membership_id: string, user_id: string, raw_body: unknown) {
    const body = parse_zod(extra_order_create_schema, raw_body);
    const { membership, property_id } = await this.load_member_context(membership_id, user_id);
    const now = this.clock.now();
    const meal_date = parse_iso_date_utc(body.meal_date);

    return run_in_tenant_tx(
      this.prisma,
      { business_id: membership.business_id, user_id },
      async (tx) => {
        const closure = await tx.mealClosure.findUnique({
          where: {
            property_id_closed_on_meal_type: {
              property_id,
              closed_on: meal_date,
              meal_type: body.meal_type,
            },
          },
        });
        if (closure) {
          throw new ConflictException({
            code: 'MEAL_CLOSED',
            message: 'This meal is closed.',
          });
        }

        const cutoff = await tx.mealCutoff.findUnique({
          where: { property_id_meal_type: { property_id, meal_type: body.meal_type } },
        });
        const cutoff_at = compute_cutoff_at_utc(
          body.meal_date,
          cutoff?.cutoff_time ?? '00:00',
          cutoff?.day_offset ?? 0,
        );
        if (now.getTime() >= cutoff_at.getTime()) {
          throw new ConflictException({
            code: 'CUTOFF_PASSED',
            message: 'Cutoff time has passed for this meal.',
          });
        }

        const sub = await tx.planSubscription.findFirst({
          where: { membership_id, ends_on: null },
          orderBy: { starts_on: 'desc' },
        });
        const unit_paise = sub?.extra_price_paise ?? 0;

        return tx.extraOrder.create({
          data: {
            id: new_uuidv7(),
            business_id: membership.business_id,
            property_id,
            membership_id,
            meal_date,
            meal_type: body.meal_type,
            quantity: body.quantity,
            unit_paise,
          },
        });
      },
    );
  }

  async cancel_extra_order(membership_id: string, order_id: string, user_id: string) {
    const { membership, property_id } = await this.load_member_context(membership_id, user_id);
    const now = this.clock.now();

    return run_in_tenant_tx(
      this.prisma,
      { business_id: membership.business_id, user_id },
      async (tx) => {
        const order = await tx.extraOrder.findFirst({
          where: { id: order_id, membership_id, cancelled_at: null },
        });
        if (!order) {
          throw new NotFoundException({
            code: 'ORDER_NOT_FOUND',
            message: 'Extra order not found.',
          });
        }

        const cutoff = await tx.mealCutoff.findUnique({
          where: { property_id_meal_type: { property_id, meal_type: order.meal_type } },
        });
        const cutoff_at = compute_cutoff_at_utc(
          format_iso_date_utc(order.meal_date),
          cutoff?.cutoff_time ?? '00:00',
          cutoff?.day_offset ?? 0,
        );
        if (now.getTime() >= cutoff_at.getTime()) {
          throw new ConflictException({
            code: 'CUTOFF_PASSED',
            message: 'Cutoff time has passed for this meal.',
          });
        }

        return tx.extraOrder.update({
          where: { id: order.id },
          data: { cancelled_at: now },
        });
      },
    );
  }

  validate_meal_type(raw: string): MealType {
    return parse_zod(meal_type_schema, raw);
  }
}
