import { Platform } from 'react-native';

const ANDROID_DEFAULT_API_URL = 'http://10.0.2.2:4000/api/v1';
const IOS_DEFAULT_API_URL = 'http://localhost:4000/api/v1';
const REQUEST_TIMEOUT_MS = 5000;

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
      data: HealthData;
    }
  | {
      ok: false;
      code: string;
      message: string;
      request_id: string | null;
    };

export function get_api_base_url(): string {
  const configured_url = process.env.EXPO_PUBLIC_API_URL?.trim();
  if (configured_url) {
    return configured_url.replace(/\/+$/, '');
  }
  return Platform.OS === 'android' ? ANDROID_DEFAULT_API_URL : IOS_DEFAULT_API_URL;
}

function is_health_success(value: unknown): value is ApiSuccess<HealthData> {
  if (typeof value !== 'object' || value === null || !('data' in value)) {
    return false;
  }
  const data = (value as { data: unknown }).data;
  if (typeof data !== 'object' || data === null) {
    return false;
  }
  const record = data as Record<string, unknown>;
  return record.status === 'ok' && record.database === 'ok' && record.cache === 'ok';
}

function is_api_error(value: unknown): value is ApiError {
  if (typeof value !== 'object' || value === null || !('error' in value)) {
    return false;
  }
  const error_obj = (value as { error: unknown }).error;
  if (typeof error_obj !== 'object' || error_obj === null) {
    return false;
  }
  const record = error_obj as Record<string, unknown>;
  return (
    typeof record.code === 'string' &&
    typeof record.message === 'string' &&
    typeof record.request_id === 'string'
  );
}

export async function get_health(): Promise<HealthResult> {
  const controller = new AbortController();
  const timer_id = setTimeout(() => {
    controller.abort();
  }, REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(`${get_api_base_url()}/health`, {
      method: 'GET',
      signal: controller.signal,
      headers: {
        accept: 'application/json',
      },
    });

    const body: unknown = await response.json().catch(() => null);

    if (response.ok && is_health_success(body)) {
      return {
        ok: true,
        data: body.data,
      };
    }

    if (is_api_error(body)) {
      return {
        ok: false,
        code: body.error.code,
        message: body.error.message,
        request_id: body.error.request_id,
      };
    }

    return {
      ok: false,
      code: response.ok ? 'INVALID_RESPONSE' : 'SERVICE_UNAVAILABLE',
      message: `API returned HTTP ${response.status}`,
      request_id: null,
    };
  } catch (err: unknown) {
    const is_timeout = err instanceof Error && err.name === 'AbortError';
    return {
      ok: false,
      code: is_timeout ? 'REQUEST_TIMEOUT' : 'NETWORK_ERROR',
      message: is_timeout ? 'Health check timed out' : 'Network request failed',
      request_id: null,
    };
  } finally {
    clearTimeout(timer_id);
  }
}
