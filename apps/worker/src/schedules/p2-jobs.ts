import { randomUUID } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';

const IST_OFFSET_MS = 330 * 60 * 1000;

function format_ist_date(date: Date): string {
  return new Date(date.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

function parse_iso_date_utc(date_str: string): Date {
  const parts = date_str.split('-');
  const y = Number(parts[0]);
  const m = Number(parts[1]);
  const d = Number(parts[2]);
  return new Date(Date.UTC(y, m - 1, d));
}

function compute_cutoff_utc(date_str: string, cutoff_time: string, day_offset: number): Date {
  const date_parts = date_str.split('-');
  const y = Number(date_parts[0]);
  const m = Number(date_parts[1]);
  const d = Number(date_parts[2]);
  const time_parts = cutoff_time.split(':');
  const hh = Number(time_parts[0]);
  const mm = Number(time_parts[1]);
  return new Date(Date.UTC(y, m - 1, d + day_offset, hh, mm, 0, 0) - IST_OFFSET_MS);
}

/**
 * Ensures deliveries exist and emits a single outbox event once per
 * (property_id, meal_date, meal_type) when a meal cutoff has passed.
 */
export async function meal_cutoff_job(
  prisma: PrismaClient,
  now: Date = new Date(),
): Promise<number> {
  const today_ist = format_ist_date(now);
  const tomorrow_ist = format_ist_date(new Date(now.getTime() + 86_400_000));
  const candidate_dates = [today_ist, tomorrow_ist];
  let processed_count = 0;

  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.is_admin', 'true', true)`;
    const cutoffs = await tx.mealCutoff.findMany();

    for (const cutoff of cutoffs) {
      for (const date_str of candidate_dates) {
        const cutoff_at = compute_cutoff_utc(date_str, cutoff.cutoff_time, cutoff.day_offset);
        const elapsed_ms = now.getTime() - cutoff_at.getTime();
        if (elapsed_ms < 0 || elapsed_ms > 15 * 60 * 1000) {
          continue;
        }

        const meal_date = parse_iso_date_utc(date_str);
        const closure = await tx.mealClosure.findUnique({
          where: {
            property_id_closed_on_meal_type: {
              property_id: cutoff.property_id,
              closed_on: meal_date,
              meal_type: cutoff.meal_type,
            },
          },
        });
        if (closure) {
          continue;
        }

        const subs = await tx.planSubscription.findMany({
          where: {
            business_id: cutoff.business_id,
            starts_on: { lte: meal_date },
            OR: [{ ends_on: null }, { ends_on: { gte: meal_date } }],
            meal_types: { has: cutoff.meal_type },
            membership: {
              property_id: cutoff.property_id,
              status: { in: ['active', 'on_notice'] },
              delivery_address: { not: null },
            },
          },
          include: {
            membership: { select: { id: true, delivery_address: true } },
          },
        });

        const skips = await tx.mealSkip.findMany({
          where: {
            property_id: cutoff.property_id,
            meal_date,
            meal_type: cutoff.meal_type,
            cancelled_at: null,
          },
          select: { membership_id: true },
        });
        const skipped_set = new Set(skips.map((s) => s.membership_id));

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
                meal_type: cutoff.meal_type,
              },
            },
          });
          if (!existing) {
            await tx.delivery.create({
              data: {
                id: randomUUID(),
                business_id: cutoff.business_id,
                property_id: cutoff.property_id,
                membership_id: sub.membership_id,
                meal_date,
                meal_type: cutoff.meal_type,
                delivery_address: addr,
              },
            });
          }
        }

        const dedupe_tag = `cutoff:${cutoff.property_id}:${date_str}:${cutoff.meal_type}`;
        const existing_event = await tx.outboxEvent.findFirst({
          where: {
            business_id: cutoff.business_id,
            event_type: 'meal.cutoff_ready',
            payload: { path: ['dedupe_tag'], equals: dedupe_tag },
          },
        });
        if (!existing_event) {
          await tx.outboxEvent.create({
            data: {
              id: randomUUID(),
              business_id: cutoff.business_id,
              event_type: 'meal.cutoff_ready',
              payload: {
                dedupe_tag,
                property_id: cutoff.property_id,
                meal_date: date_str,
                meal_type: cutoff.meal_type,
              },
            },
          });
          processed_count += 1;
        }
      }
    }
  });

  return processed_count;
}

/**
 * Closes resolved tickets that have had no activity for 7 days.
 */
export async function ticket_autoclose_job(
  prisma: PrismaClient,
  now: Date = new Date(),
): Promise<number> {
  const cutoff_date = new Date(now.getTime() - 7 * 86_400_000);

  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.is_admin', 'true', true)`;
    const result = await tx.ticket.updateMany({
      where: {
        status: 'resolved',
        last_activity_at: { lte: cutoff_date },
      },
      data: {
        status: 'closed',
      },
    });
    return result.count;
  });
}
