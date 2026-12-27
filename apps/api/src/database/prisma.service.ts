import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

const HEALTH_TIMEOUT_MS = 2000;

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  async onModuleInit(): Promise<void> {
    if (process.env.NODE_ENV === 'test' && process.env.CONNECT_ON_BOOT === 'false') {
      return;
    }
    try {
      await this.$connect();
    } catch {
      // Allow API process to start and report 503 via /api/v1/health until DB recovers.
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }

  async check_database(): Promise<boolean> {
    let timer: NodeJS.Timeout | undefined;
    try {
      const timeout_promise = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('db_timeout')), HEALTH_TIMEOUT_MS);
      });
      await Promise.race([this.$queryRaw`SELECT 1`, timeout_promise]);
      return true;
    } catch {
      return false;
    } finally {
      if (timer) {
        clearTimeout(timer);
      }
    }
  }
}
