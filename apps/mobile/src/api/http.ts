import { get_api_base_url } from './client';

export interface ApiEnvelope<T> {
  data: T;
  meta?: Record<string, unknown>;
}

export interface ApiErrorPayload {
  error: {
    code: string;
    message: string;
    details?: unknown[];
    request_id?: string;
  };
}

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details: unknown[];
  public readonly request_id: string | null;

  constructor(params: {
    status: number;
    code: string;
    message: string;
    details?: unknown[];
    request_id?: string | null;
  }) {
    super(params.message);
    this.name = 'ApiClientError';
    this.status = params.status;
    this.code = params.code;
    this.details = params.details ?? [];
    this.request_id = params.request_id ?? null;
  }
}

export interface TokenPair {
  access_token: string;
  refresh_token: string;
}

export interface HttpAuthHooks {
  get_access_token: () => string | null;
  get_refresh_token: () => string | null;
  set_tokens: (tokens: TokenPair) => Promise<void>;
  on_auth_failure: () => Promise<void>;
}

let auth_hooks: HttpAuthHooks | null = null;
let refresh_in_flight: Promise<string | null> | null = null;

export function configure_http_auth(hooks: HttpAuthHooks): void {
  auth_hooks = hooks;
}

export function reset_http_refresh_state(): void {
  refresh_in_flight = null;
}

async function perform_token_refresh(): Promise<string | null> {
  if (!auth_hooks) {
    return null;
  }
  const refresh_token = auth_hooks.get_refresh_token();
  if (!refresh_token) {
    await auth_hooks.on_auth_failure();
    return null;
  }

  try {
    const response = await fetch(`${get_api_base_url()}/auth/token-refreshes`, {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ refresh_token }),
    });

    if (!response.ok) {
      await auth_hooks.on_auth_failure();
      return null;
    }

    const body = (await response.json()) as ApiEnvelope<TokenPair>;
    const next_tokens = body.data;
    if (!next_tokens?.access_token || !next_tokens?.refresh_token) {
      await auth_hooks.on_auth_failure();
      return null;
    }

    await auth_hooks.set_tokens(next_tokens);
    return next_tokens.access_token;
  } catch {
    await auth_hooks.on_auth_failure();
    return null;
  }
}

function get_or_start_refresh(): Promise<string | null> {
  if (!refresh_in_flight) {
    refresh_in_flight = perform_token_refresh().finally(() => {
      refresh_in_flight = null;
    });
  }
  return refresh_in_flight;
}

export interface HttpRequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  skip_auth?: boolean;
  headers?: Record<string, string>;
  timeout_ms?: number;
}

export async function http_request<T>(
  path: string,
  options: HttpRequestOptions = {},
  is_retry = false,
): Promise<T> {
  const method = options.method ?? 'GET';
  const timeout_ms = options.timeout_ms ?? 10000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout_ms);

  const headers: Record<string, string> = {
    accept: 'application/json',
    ...options.headers,
  };

  if (options.body !== undefined) {
    headers['content-type'] = 'application/json';
  }

  if (!options.skip_auth && auth_hooks) {
    const token = auth_hooks.get_access_token();
    if (token) {
      headers.authorization = `Bearer ${token}`;
    }
  }

  try {
    const response = await fetch(`${get_api_base_url()}${path}`, {
      method,
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
    });

    if (response.status === 204) {
      return undefined as T;
    }

    const json: unknown = await response.json().catch(() => null);

    if (response.status === 401 && !options.skip_auth && !is_retry) {
      const next_access_token = await get_or_start_refresh();
      if (next_access_token) {
        return http_request<T>(path, options, true);
      }
    }

    if (!response.ok) {
      const payload = json as ApiErrorPayload | null;
      throw new ApiClientError({
        status: response.status,
        code: payload?.error?.code ?? 'HTTP_ERROR',
        message: payload?.error?.message ?? `Request failed with status ${response.status}`,
        details: payload?.error?.details,
        request_id: payload?.error?.request_id ?? null,
      });
    }

    if (typeof json === 'object' && json !== null && 'data' in json) {
      return (json as ApiEnvelope<T>).data;
    }
    return json as T;
  } catch (err: unknown) {
    if (err instanceof ApiClientError) {
      throw err;
    }
    const is_timeout = err instanceof Error && err.name === 'AbortError';
    throw new ApiClientError({
      status: 0,
      code: is_timeout ? 'REQUEST_TIMEOUT' : 'NETWORK_ERROR',
      message: is_timeout ? 'Request timed out' : 'Network request failed',
    });
  } finally {
    clearTimeout(timer);
  }
}
