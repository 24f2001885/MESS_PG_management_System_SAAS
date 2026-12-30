import { z } from 'zod';

const DEFAULT_API_URL = 'http://localhost:4000';
const REQUEST_TIMEOUT_MS = 8000;

export type VerificationStatus = 'pending' | 'verified' | 'rejected';

export interface AdminBusiness {
  id: string;
  name: string;
  kind: string;
  owner_user_id: string;
  owner_name: string;
  owner_phone_masked: string;
  verification_status: VerificationStatus;
  suspended: boolean;
  city: string | null;
  created_at: string;
  updated_at: string;
}

export interface AdminAuditLogEntry {
  id: string;
  actor_id: string | null;
  actor_label: string | null;
  business_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string;
  changes: Record<string, unknown>;
  created_at: string;
}

export interface AdminListResult<T> {
  items: T[];
  next_cursor: string | null;
}

export type AdminApiResult<T> =
  | {
      ok: true;
      data: T;
      meta?: Record<string, unknown>;
    }
  | {
      ok: false;
      status: number | null;
      code: string;
      message: string;
      request_id: string | null;
    };

const API_ERROR_SCHEMA = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.array(z.unknown()).optional().default([]),
    request_id: z.string(),
  }),
});

export function get_admin_api_base_url(): string {
  const configured =
    (typeof window === 'undefined' ? process.env.API_URL : process.env.NEXT_PUBLIC_API_URL) ??
    process.env.API_URL ??
    DEFAULT_API_URL;
  return configured.replace(/\/+$/, '');
}

export function read_csrf_token_from_cookie(): string | null {
  if (typeof document === 'undefined') {
    return null;
  }
  const cookies = document.cookie.split(';');
  for (const part of cookies) {
    const trimmed = part.trim();
    if (trimmed.startsWith('mm_csrf=')) {
      return decodeURIComponent(trimmed.slice('mm_csrf='.length));
    }
    if (trimmed.startsWith('csrf_token=')) {
      return decodeURIComponent(trimmed.slice('csrf_token='.length));
    }
    if (trimmed.startsWith('XSRF-TOKEN=')) {
      return decodeURIComponent(trimmed.slice('XSRF-TOKEN='.length));
    }
  }
  return null;
}

interface RequestOptions {
  method: 'GET' | 'PATCH' | 'POST' | 'DELETE';
  path: string;
  body?: unknown;
  csrf_token?: string | null;
}

async function admin_request<T>(options: RequestOptions): Promise<AdminApiResult<T>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  const headers: Record<string, string> = {
    accept: 'application/json',
  };

  if (options.body !== undefined) {
    headers['content-type'] = 'application/json';
  }

  if (options.method !== 'GET') {
    const token = options.csrf_token ?? read_csrf_token_from_cookie();
    if (token) {
      headers['X-CSRF-Token'] = token;
    }
  }

  try {
    const response = await fetch(`${get_admin_api_base_url()}/api/v1${options.path}`, {
      method: options.method,
      credentials: 'include',
      cache: 'no-store',
      signal: controller.signal,
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });

    const json: unknown = await response.json().catch(() => null);

    if (response.ok) {
      if (typeof json === 'object' && json !== null && 'data' in json) {
        const envelope = json as { data: T; meta?: Record<string, unknown> };
        return {
          ok: true,
          data: envelope.data,
          meta: envelope.meta,
        };
      }
      return {
        ok: true,
        data: json as T,
      };
    }

    const parsed_err = API_ERROR_SCHEMA.safeParse(json);
    if (parsed_err.success) {
      return {
        ok: false,
        status: response.status,
        code: parsed_err.data.error.code,
        message: parsed_err.data.error.message,
        request_id: parsed_err.data.error.request_id,
      };
    }

    return {
      ok: false,
      status: response.status,
      code:
        response.status === 401
          ? 'UNAUTHORIZED'
          : response.status === 403
            ? 'FORBIDDEN'
            : 'API_ERROR',
      message: `Request failed with HTTP ${response.status}.`,
      request_id: null,
    };
  } catch (err: unknown) {
    const is_timeout = err instanceof Error && err.name === 'AbortError';
    return {
      ok: false,
      status: null,
      code: is_timeout ? 'REQUEST_TIMEOUT' : 'NETWORK_ERROR',
      message: is_timeout ? 'Admin API request timed out.' : 'Unable to reach Admin API.',
      request_id: null,
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function list_admin_businesses(params: {
  verification_status?: VerificationStatus | '';
  cursor?: string | null;
}): Promise<AdminApiResult<AdminBusiness[]>> {
  const qs = new URLSearchParams();
  if (params.verification_status) {
    qs.set('verification_status', params.verification_status);
  }
  if (params.cursor) {
    qs.set('cursor', params.cursor);
  }
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return admin_request<AdminBusiness[]>({
    method: 'GET',
    path: `/admin/businesses${suffix}`,
  });
}

export async function update_admin_business(
  business_id: string,
  payload: {
    verification_status?: VerificationStatus;
    suspended?: boolean;
    reason: string;
  },
  csrf_token?: string | null,
): Promise<AdminApiResult<AdminBusiness>> {
  return admin_request<AdminBusiness>({
    method: 'PATCH',
    path: `/admin/businesses/${encodeURIComponent(business_id)}`,
    body: payload,
    csrf_token,
  });
}

export async function change_admin_user_phone(
  user_id: string,
  payload: {
    phone: string;
    reason: string;
  },
  csrf_token?: string | null,
): Promise<AdminApiResult<{ id: string; phone: string }>> {
  return admin_request<{ id: string; phone: string }>({
    method: 'PATCH',
    path: `/admin/users/${encodeURIComponent(user_id)}/phone`,
    body: payload,
    csrf_token,
  });
}

export async function list_admin_audit_logs(params: {
  cursor?: string | null;
  action?: string;
  entity_type?: string;
  business_id?: string;
}): Promise<AdminApiResult<AdminAuditLogEntry[]>> {
  const qs = new URLSearchParams();
  if (params.cursor) qs.set('cursor', params.cursor);
  if (params.action) qs.set('action', params.action);
  if (params.entity_type) qs.set('entity_type', params.entity_type);
  if (params.business_id) qs.set('business_id', params.business_id);
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return admin_request<AdminAuditLogEntry[]>({
    method: 'GET',
    path: `/admin/audit-logs${suffix}`,
  });
}

export interface AdminSessionUser {
  id: string;
  phone: string;
  full_name: string | null;
  is_platform_admin: boolean;
}

export async function get_admin_session(): Promise<AdminApiResult<AdminSessionUser>> {
  const res = await admin_request<{ user: AdminSessionUser }>({
    method: 'GET',
    path: '/users/me',
  });
  if (!res.ok) {
    return res;
  }
  if (!res.data.user?.is_platform_admin) {
    return {
      ok: false,
      status: 403,
      code: 'FORBIDDEN',
      message: 'Platform admin access is required.',
      request_id: null,
    };
  }
  return {
    ok: true,
    data: res.data.user,
    meta: res.meta,
  };
}

export async function sign_in_admin(payload: {
  phone: string;
  password: string;
}): Promise<AdminApiResult<AdminSessionUser>> {
  const res = await admin_request<{ user: AdminSessionUser }>({
    method: 'POST',
    path: '/auth/password-sessions',
    body: {
      phone: payload.phone,
      password: payload.password,
      device_name: 'MessMate Platform Web',
      cookie_mode: true,
    },
  });
  if (!res.ok) {
    return res;
  }
  if (!res.data.user?.is_platform_admin) {
    await sign_out_admin();
    return {
      ok: false,
      status: 403,
      code: 'FORBIDDEN',
      message: 'Platform admin access is required.',
      request_id: null,
    };
  }
  return {
    ok: true,
    data: res.data.user,
    meta: res.meta,
  };
}

export async function sign_out_admin(): Promise<AdminApiResult<null>> {
  return admin_request<null>({
    method: 'DELETE',
    path: '/auth/sessions/current',
  });
}
