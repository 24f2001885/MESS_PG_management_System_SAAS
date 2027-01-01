import { PrismaClient } from '@prisma/client';
import { Worker } from 'bullmq';
import Redis from 'ioredis';
import pino from 'pino';
import { z } from 'zod';
import { create_worker_push_provider, process_outbox_batch } from './processors/outbox.processor';
import { meal_cutoff_job, ticket_autoclose_job } from './schedules/p2-jobs';

const worker_env_schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  VALKEY_URL: z.string().min(1, 'VALKEY_URL is required'),
  DATABASE_URL: z.string().optional(),
  PUSH_PROVIDER: z.enum(['fake', 'expo']).default('fake'),
});

const HEARTBEAT_QUEUE = 'system-heartbeat';

async function bootstrap(): Promise<void> {
  const env = worker_env_schema.parse(process.env);
  const logger = pino({
    level: env.NODE_ENV === 'production' ? 'info' : 'debug',
  });

  const connection = new Redis(env.VALKEY_URL, {
    maxRetriesPerRequest: null,
  });

  const prisma = new PrismaClient();
  const push_provider = create_worker_push_provider(env.PUSH_PROVIDER, env.NODE_ENV);

  const worker = new Worker(
    HEARTBEAT_QUEUE,
    async (job) => {
      logger.info({ job_id: job.id, job_name: job.name }, 'heartbeat_processed');
      return { ok: true };
    },
    { connection },
  );

  worker.on('failed', (job, error) => {
    logger.error({ job_id: job?.id, error: error.message }, 'worker_job_failed');
  });

  const outbox_timer = env.DATABASE_URL
    ? setInterval(() => {
        void process_outbox_batch(prisma, push_provider).catch((error: unknown) => {
          const message = error instanceof Error ? error.message : 'outbox_error';
          logger.error({ error: message }, 'outbox_tick_failed');
        });
      }, 5000)
    : null;

  const cutoff_timer = env.DATABASE_URL
    ? setInterval(
        () => {
          void meal_cutoff_job(prisma).catch((error: unknown) => {
            const message = error instanceof Error ? error.message : 'cutoff_job_error';
            logger.error({ error: message }, 'meal_cutoff_job_failed');
          });
        },
        5 * 60 * 1000,
      )
    : null;

  const autoclose_timer = env.DATABASE_URL
    ? setInterval(
        () => {
          void ticket_autoclose_job(prisma).catch((error: unknown) => {
            const message = error instanceof Error ? error.message : 'autoclose_job_error';
            logger.error({ error: message }, 'ticket_autoclose_job_failed');
          });
        },
        60 * 60 * 1000,
      )
    : null;

  let shutting_down = false;
  const shutdown = async (signal: string): Promise<void> => {
    if (shutting_down) {
      return;
    }
    shutting_down = true;
    logger.info({ signal }, 'worker_stopping');
    if (outbox_timer) clearInterval(outbox_timer);
    if (cutoff_timer) clearInterval(cutoff_timer);
    if (autoclose_timer) clearInterval(autoclose_timer);
    await worker.close();
    await prisma.$disconnect();
    await connection.quit();
    logger.info('worker_stopped');
    process.exit(0);
  };

  process.on('SIGTERM', () => {
    void shutdown('SIGTERM');
  });
  process.on('SIGINT', () => {
    void shutdown('SIGINT');
  });

  logger.info({ queue: HEARTBEAT_QUEUE }, 'worker_started');
}

bootstrap().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : 'worker_bootstrap_failed';
  process.stderr.write(`${message}\n`);
  process.exit(1);
});
