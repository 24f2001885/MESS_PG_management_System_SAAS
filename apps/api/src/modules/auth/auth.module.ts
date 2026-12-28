import { Module } from '@nestjs/common';
import { AuthGuard } from '../../common/guards/auth.guard';
import { create_otp_provider, OtpProvider } from '../../common/providers/otp.provider';
import { PrismaService } from '../../database/prisma.service';
import { ValkeyService } from '../../database/valkey.service';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';

@Module({
  controllers: [AuthController],
  providers: [
    AuthService,
    AuthGuard,
    PrismaService,
    ValkeyService,
    {
      provide: OtpProvider,
      useFactory: create_otp_provider,
    },
  ],
  exports: [AuthService, AuthGuard, PrismaService, OtpProvider],
})
export class AuthModule {}
