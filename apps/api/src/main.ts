import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NextFunction, Request, Response } from 'express';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { request_id_middleware } from './common/middleware/request-id.middleware';
import { load_env, parse_cors_origins } from './config/env.schema';

const MAX_CSV_BYTES = 5 * 1024 * 1024;

function raw_csv_middleware(req: Request, _res: Response, next: NextFunction): void {
  const content_type = String(req.headers['content-type'] ?? '').toLowerCase();
  if (
    req.method === 'PUT' &&
    (content_type.startsWith('text/csv') || content_type.startsWith('application/csv'))
  ) {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total <= MAX_CSV_BYTES) {
        chunks.push(chunk);
      }
    });
    req.on('end', () => {
      req.body = Buffer.concat(chunks);
      next();
    });
    req.on('error', next);
    return;
  }
  next();
}

export function configure_app(app: INestApplication, cors_origins: string[] = []): void {
  app.use(raw_csv_middleware);
  app.use(request_id_middleware);
  app.setGlobalPrefix('api/v1');
  app.useGlobalFilters(new HttpExceptionFilter());
  if (cors_origins.length > 0) {
    app.enableCors({
      origin: cors_origins,
      credentials: true,
    });
  }
  app.enableShutdownHooks();
}

async function bootstrap(): Promise<void> {
  const env = load_env();
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  app.useLogger(app.get(Logger));
  configure_app(app, parse_cors_origins(env.CORS_ORIGINS));
  await app.listen(env.API_PORT, '0.0.0.0');
}

if (require.main === module) {
  bootstrap().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : 'bootstrap_failed';
    process.stderr.write(`${JSON.stringify({ level: 'error', message })}\n`);
    process.exit(1);
  });
}
