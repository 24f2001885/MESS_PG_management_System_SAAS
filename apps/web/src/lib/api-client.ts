import { z } from 'zod';

const DEFAULT_API_URL = 'http://localhost:4000';
const REQUEST_TIMEOUT_MS = 3000;

// NOTE: Replace with imports from '@messmate/shared/types/health' after p0 integration.
export interface HealthData {
  status: 'ok';
  database: 'ok';
  cache: 'ok';
}

export interface ApiSuccess<T> {
  data: T;
  meta?: Record<string, unknown>;
}

export interface ApiError {
  error: {
    code: string;
    message: string;
    details: unknown[];
    request_id: string;
  };
}

export type HealthResult =
  | {
      ok: true;
      status_code: number;
      data: HealthData;
    }
  | {
      ok: false;
      status_code: number | null;
      code: string;
      message: string;
      request_id: string | null;
    };

const HEALTH_SUCCESS_SCHEMA = z.object({
  data: z.object({
    status: z.literal('ok'),
    database: z.literal('ok'),
    cache: z.literal('ok'),
  }),
  meta: z.record(z.unknown()).optional(),
});

const API_ERROR_SCHEMA = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.array(z.unknown()),
    request_id: z.string(),
  }),
});

export function get_runtime_api_url(): string {
  const raw_url = process.env.API_URL ?? DEFAULT_API_URL;
  return raw_url.replace(/\/+$/, '');
}

export async function get_api_health(): Promise<HealthResult> {
  const controller = new AbortController();
  const timer_id = setTimeout(() => {
    controller.abort();
  }, REQUEST_TIMEOUT_MS);

  try {
    const endpoint = `${get_runtime_api_url()}/api/v1/health`;
    const response = await fetch(endpoint, {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
      headers: {
        accept: 'application/json',
      },
    });

    const body: unknown = await response.json().catch(() => null);

    if (response.ok) {
      const parsed_success = HEALTH_SUCCESS_SCHEMA.safeParse(body);
      if (parsed_success.success) {
        return {
          ok: true,
          status_code: response.status,
          data: parsed_success.data.data,
        };
      }
      return {
        ok: false,
        status_code: response.status,
        code: 'INVALID_RESPONSE',
        message: 'Unexpected health response format from API.',
        request_id: null,
      };
    }

    const parsed_error = API_ERROR_SCHEMA.safeParse(body);
    if (parsed_error.success) {
      return {
        ok: false,
        status_code: response.status,
        code: parsed_error.data.error.code,
        message: parsed_error.data.error.message,
        request_id: parsed_error.data.error.request_id,
      };
    }

    return {
      ok: false,
      status_code: response.status,
      code: 'SERVICE_UNAVAILABLE',
      message: `API returned HTTP ${response.status}.`,
      request_id: null,
    };
  } catch (err: unknown) {
    const is_timeout = err instanceof Error && err.name === 'AbortError';
    return {
      ok: false,
      status_code: null,
      code: is_timeout ? 'REQUEST_TIMEOUT' : 'NETWORK_ERROR',
      message: is_timeout
        ? 'API health check timed out after 3 seconds.'
        : 'Unable to reach API service.',
      request_id: null,
    };
  } finally {
    clearTimeout(timer_id);
  }
}
