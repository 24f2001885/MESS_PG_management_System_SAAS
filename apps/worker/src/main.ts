import { Worker } from 'bullmq';
import Redis from 'ioredis';
import pino from 'pino';
import { z } from 'zod';

const worker_env_schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  VALKEY_URL: z.string().min(1, 'VALKEY_URL is required'),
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

  let shutting_down = false;
  const shutdown = async (signal: string): Promise<void> => {
    if (shutting_down) {
      return;
    }
    shutting_down = true;
    logger.info({ signal }, 'worker_stopping');
    await worker.close();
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
  process.stderr.write(`${JSON.stringify({ level: 'error', message })}\n`);
  process.exit(1);
});
