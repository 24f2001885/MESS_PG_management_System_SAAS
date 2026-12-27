import { Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import type { RequestWithId } from './common/middleware/request-id.middleware';
import { HealthModule } from './modules/health/health.module';

@Module({
  imports: [
    LoggerModule.forRoot({
      pinoHttp: {
        level: process.env.NODE_ENV === 'production' ? 'info' : 'debug',
        redact: [
          'req.headers.authorization',
          'req.headers.cookie',
          'req.body.code',
          'req.body.password',
        ],
        genReqId: (req) => (req as RequestWithId).request_id ?? 'unknown',
        customProps: (req) => ({
          request_id: (req as RequestWithId).request_id ?? 'unknown',
        }),
        autoLogging: process.env.NODE_ENV !== 'test',
      },
    }),
    HealthModule,
  ],
})
export class AppModule {}
