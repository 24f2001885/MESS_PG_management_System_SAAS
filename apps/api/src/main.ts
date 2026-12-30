import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import express from 'express';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { request_id_middleware } from './common/middleware/request-id.middleware';
import { load_env, parse_cors_origins } from './config/env.schema';

export function configure_app(app: INestApplication, cors_origins: string[] = []): void {
  app.use(express.raw({ type: ['text/csv', 'application/csv'], limit: '5mb' }));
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
