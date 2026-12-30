import { Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import type { RequestWithId } from './common/middleware/request-id.middleware';
import { AdminModule } from './modules/admin/admin.module';
import { AuthModule } from './modules/auth/auth.module';
import { BusinessesModule } from './modules/businesses/businesses.module';
import { HealthModule } from './modules/health/health.module';
import { ImportsModule } from './modules/imports/imports.module';
import { MembersModule } from './modules/members/members.module';
import { UsersModule } from './modules/users/users.module';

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
    AuthModule,
    UsersModule,
    BusinessesModule,
    MembersModule,
    ImportsModule,
    AdminModule,
  ],
})
export class AppModule {}
