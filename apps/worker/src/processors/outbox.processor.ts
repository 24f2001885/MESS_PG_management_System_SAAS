import { randomUUID } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';

export interface WorkerPushMessage {
  to: string;
  title: string;
  body: string;
  data?: Record<string, string>;
}

export interface WorkerPushResult {
  token: string;
  ok: boolean;
  error_code?: string;
}

export interface WorkerPushProvider {
  send_batch(messages: WorkerPushMessage[]): Promise<WorkerPushResult[]>;
}

export class ExpoWorkerPushProvider implements WorkerPushProvider {
  async send_batch(messages: WorkerPushMessage[]): Promise<WorkerPushResult[]> {
    if (messages.length === 0) {
      return [];
    }
    const response = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify(messages),
    });
    if (!response.ok) {
      throw new Error(`Expo push HTTP ${response.status}`);
    }
    const json = (await response.json()) as {
      data?: Array<{ status: string; details?: { error?: string } }>;
    };
    const tickets = json.data ?? [];
    return messages.map((msg, idx) => {
      const t = tickets[idx];
      if (!t || t.status === 'ok') {
        return { token: msg.to, ok: true };
      }
      return { token: msg.to, ok: false, error_code: t.details?.error ?? 'PushError' };
    });
  }
}

export class NoopWorkerPushProvider implements WorkerPushProvider {
  async send_batch(messages: WorkerPushMessage[]): Promise<WorkerPushResult[]> {
    return messages.map((msg) => ({ token: msg.to, ok: true }));
  }
}

export function create_worker_push_provider(
  provider_name: string = process.env.PUSH_PROVIDER ?? 'fake',
  node_env: string = process.env.NODE_ENV ?? 'development',
): WorkerPushProvider {
  if (node_env === 'production' && provider_name === 'fake') {
    throw new Error('PUSH_PROVIDER cannot be "fake" in production.');
  }
  return provider_name === 'expo' ? new ExpoWorkerPushProvider() : new NoopWorkerPushProvider();
}

interface ClaimedOutboxRow {
  id: string;
  business_id: string | null;
  event_type: string;
  payload: Record<string, unknown>;
  attempts: number;
}

interface NotificationSpec {
  user_ids: string[];
  title: string;
  body: string;
  data: Record<string, string>;
}

async function resolve_notification_spec(
  tx: Pick<PrismaClient, 'membership'>,
  row: ClaimedOutboxRow,
): Promise<NotificationSpec | null> {
  const payload = row.payload;

  if (row.event_type === 'notice.created') {
    const property_id = typeof payload.property_id === 'string' ? payload.property_id : '';
    const notice_id = typeof payload.notice_id === 'string' ? payload.notice_id : row.id;
    const title = typeof payload.title === 'string' ? payload.title : 'New Notice';
    const body = typeof payload.body === 'string' ? payload.body : '';
    if (!property_id) {
      return null;
    }
    const members = await tx.membership.findMany({
      where: {
        property_id,
        status: { in: ['active', 'on_notice'] },
      },
      select: { user_id: true },
    });
    return {
      user_ids: [...new Set(members.map((m) => m.user_id))],
      title,
      body,
      data: { screen: 'notice', id: notice_id },
    };
  }

  if (row.event_type.startsWith('ticket.')) {
    const ticket_id = typeof payload.ticket_id === 'string' ? payload.ticket_id : row.id;
    const created_by = typeof payload.created_by === 'string' ? payload.created_by : '';
    const sender_id = typeof payload.sender_id === 'string' ? payload.sender_id : '';
    const recipients = new Set<string>();
    if (created_by && created_by !== sender_id) {
      recipients.add(created_by);
    }
    if (row.business_id) {
      const managers = await tx.membership.findMany({
        where: {
          business_id: row.business_id,
          role: { in: ['owner', 'staff'] },
          status: 'active',
        },
        select: { user_id: true },
      });
      for (const m of managers) {
        if (m.user_id !== sender_id) {
          recipients.add(m.user_id);
        }
      }
    }
    return {
      user_ids: [...recipients],
      title: 'Ticket Update',
      body:
        typeof payload.subject === 'string'
          ? payload.subject
          : 'There is a new update on your support ticket.',
      data: { screen: 'ticket', id: ticket_id },
    };
  }

  if (row.event_type === 'meal.closed' || row.event_type === 'meal.cutoff_ready') {
    const property_id = typeof payload.property_id === 'string' ? payload.property_id : '';
    const meal_type = typeof payload.meal_type === 'string' ? payload.meal_type : 'meal';
    if (!property_id) {
      return null;
    }
    const recipients = await tx.membership.findMany({
      where: {
        property_id,
        status: { in: ['active', 'on_notice'] },
      },
      select: { user_id: true },
    });
    return {
      user_ids: [...new Set(recipients.map((m) => m.user_id))],
      title: row.event_type === 'meal.closed' ? 'Meal Closed' : 'Kitchen Count Ready',
      body: `Update for ${meal_type}.`,
      data: { screen: 'menu', id: property_id },
    };
  }

  return null;
}

export async function process_outbox_batch(
  prisma: PrismaClient,
  push_provider: WorkerPushProvider,
  now: Date = new Date(),
  batch_size: number = 10,
): Promise<number> {
  const claimed = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.is_admin', 'true', true)`;
    const rows = await tx.$queryRaw<ClaimedOutboxRow[]>`
      SELECT id, business_id, event_type, payload, attempts
      FROM outbox_events
      WHERE status = 'pending' AND next_run_at <= ${now}
      ORDER BY created_at ASC
      LIMIT ${batch_size}
      FOR UPDATE SKIP LOCKED
    `;
    if (rows.length > 0) {
      const ids = rows.map((r) => r.id);
      await tx.outboxEvent.updateMany({
        where: { id: { in: ids } },
        data: { status: 'processing' },
      });
    }
    return rows;
  });

  for (const row of claimed) {
    try {
      await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT set_config('app.is_admin', 'true', true)`;
        const spec = await resolve_notification_spec(tx, row);

        if (spec && spec.user_ids.length > 0) {
          const tokens = await tx.deviceToken.findMany({
            where: { user_id: { in: spec.user_ids } },
          });

          const new_notifications = spec.user_ids.map((user_id) => ({
            id: randomUUID(),
            business_id: row.business_id,
            user_id,
            dedupe_key: `${row.id}:${user_id}`,
            title: spec.title,
            body: spec.body,
            data: spec.data,
            sent_at: now,
          }));

          await tx.notification.createMany({
            data: new_notifications,
            skipDuplicates: true,
          });

          if (tokens.length > 0) {
            const messages: WorkerPushMessage[] = tokens.map((t) => ({
              to: t.token,
              title: spec.title,
              body: spec.body,
              data: spec.data,
            }));
            const results = await push_provider.send_batch(messages);
            const dead_tokens = results
              .filter((r) => !r.ok && r.error_code === 'DeviceNotRegistered')
              .map((r) => r.token);
            if (dead_tokens.length > 0) {
              await tx.deviceToken.deleteMany({
                where: { token: { in: dead_tokens } },
              });
            }
          }
        }

        await tx.outboxEvent.update({
          where: { id: row.id },
          data: { status: 'sent', sent_at: now, last_error: null },
        });
      });
    } catch (error: unknown) {
      const next_attempts = row.attempts + 1;
      const failed = next_attempts >= 5;
      const backoff_ms = Math.pow(2, next_attempts) * 1000;
      const msg = error instanceof Error ? error.message : 'outbox_dispatch_error';

      await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT set_config('app.is_admin', 'true', true)`;
        await tx.outboxEvent.update({
          where: { id: row.id },
          data: {
            status: failed ? 'failed' : 'pending',
            attempts: next_attempts,
            next_run_at: new Date(now.getTime() + backoff_ms),
            last_error: msg,
          },
        });
      });
    }
  }

  return claimed.length;
}
