import { Module } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { ValkeyService } from '../../database/valkey.service';
import { HealthController } from './health.controller';
import { HealthService } from './health.service';

@Module({
  controllers: [HealthController],
  providers: [HealthService, PrismaService, ValkeyService],
})
export class HealthModule {}
