import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import type { HealthResponse } from '@messmate/shared/types/health';
import { HealthService } from './health.service';

@Controller('health')
export class HealthController {
  constructor(private readonly health_service: HealthService) {}

  @Get()
  async get_health(): Promise<HealthResponse> {
    const result = await this.health_service.check();
    if (!result.ok) {
      const details: string[] = [];
      if (!result.database) {
        details.push('database_unavailable');
      }
      if (!result.cache) {
        details.push('cache_unavailable');
      }
      throw new ServiceUnavailableException({
        code: 'SERVICE_UNAVAILABLE',
        message: 'One or more dependencies are unavailable. Please try again.',
        details,
      });
    }

    return {
      data: {
        status: 'ok',
        database: 'ok',
        cache: 'ok',
      },
      meta: {},
    };
  }
}
