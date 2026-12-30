import { Injectable, OnModuleDestroy } from '@nestjs/common';
import Redis from 'ioredis';

const HEALTH_TIMEOUT_MS = 2000;

@Injectable()
export class ValkeyService implements OnModuleDestroy {
  private readonly client: Redis;

  constructor() {
    const valkey_url = process.env.VALKEY_URL ?? 'redis://localhost:6379';
    this.client = new Redis(valkey_url, {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      connectTimeout: HEALTH_TIMEOUT_MS,
      enableOfflineQueue: false,
    });
    this.client.on('error', () => {
      // Errors are surfaced cleanly through check_cache() and rate limiters.
    });
  }

  async onModuleDestroy(): Promise<void> {
    try {
      await this.client.quit();
    } catch {
      this.client.disconnect();
    }
  }

  async get_connected_client(): Promise<Redis> {
    if (this.client.status === 'wait') {
      await this.client.connect();
    }
    return this.client;
  }

  async check_cache(): Promise<boolean> {
    let timer: NodeJS.Timeout | undefined;
    try {
      const client = await this.get_connected_client();
      const timeout_promise = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('cache_timeout')), HEALTH_TIMEOUT_MS);
      });
      const reply = await Promise.race([client.ping(), timeout_promise]);
      return reply === 'PONG';
    } catch {
      return false;
    } finally {
      if (timer) {
        clearTimeout(timer);
      }
    }
  }
}
