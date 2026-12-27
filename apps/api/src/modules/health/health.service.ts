import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { ValkeyService } from '../../database/valkey.service';

export interface HealthCheckResult {
  ok: boolean;
  database: boolean;
  cache: boolean;
}

@Injectable()
export class HealthService {
  constructor(
    private readonly prisma_service: PrismaService,
    private readonly valkey_service: ValkeyService,
  ) {}

  async check(): Promise<HealthCheckResult> {
    const [database, cache] = await Promise.all([
      this.prisma_service.check_database(),
      this.valkey_service.check_cache(),
    ]);

    return {
      ok: database && cache,
      database,
      cache,
    };
  }
}
