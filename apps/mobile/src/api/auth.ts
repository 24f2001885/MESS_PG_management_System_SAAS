import { http_request, type TokenPair } from './http';

export type UserLanguage = 'en' | 'hi';

export interface UserProfile {
  id: string;
  phone: string;
  full_name: string | null;
  language: UserLanguage;
  dob?: string | null;
  is_platform_admin?: boolean;
}

export interface MembershipSummary {
  id: string;
  business_id: string;
  business_name?: string;
  property_id: string | null;
  role: 'owner' | 'staff' | 'member';
  status: 'invited' | 'pending' | 'active' | 'on_notice' | 'left';
  permissions: string[];
}

export interface SessionResponse extends TokenPair {
  user: UserProfile;
}

export function request_otp(phone: string): Promise<{ expires_in: number }> {
  return http_request<{ expires_in: number }>('/auth/otp-requests', {
    method: 'POST',
    body: { phone },
    skip_auth: true,
  });
}

export function verify_otp_session(payload: {
  phone: string;
  code: string;
  device_name: string;
}): Promise<SessionResponse> {
  return http_request<SessionResponse>('/auth/sessions', {
    method: 'POST',
    body: payload,
    skip_auth: true,
  });
}

export function create_password_session(payload: {
  phone: string;
  password: string;
}): Promise<SessionResponse> {
  return http_request<SessionResponse>('/auth/password-sessions', {
    method: 'POST',
    body: payload,
    skip_auth: true,
  });
}

export function refresh_tokens(refresh_token: string): Promise<TokenPair> {
  return http_request<TokenPair>('/auth/token-refreshes', {
    method: 'POST',
    body: { refresh_token },
    skip_auth: true,
  });
}

export function logout_current_session(): Promise<void> {
  return http_request<void>('/auth/sessions/current', {
    method: 'DELETE',
  });
}

export function get_me(): Promise<{ user: UserProfile; memberships: MembershipSummary[] }> {
  return http_request<{ user: UserProfile; memberships: MembershipSummary[] }>('/users/me');
}

export function update_me(payload: {
  full_name?: string;
  language?: UserLanguage;
  password?: string;
}): Promise<{ user: UserProfile; memberships: MembershipSummary[] }> {
  return http_request<{ user: UserProfile; memberships: MembershipSummary[] }>('/users/me', {
    method: 'PATCH',
    body: payload,
  });
}

export function delete_me(code: string): Promise<{ deletion_due_on: string }> {
  return http_request<{ deletion_due_on: string }>('/users/me', {
    method: 'DELETE',
    body: { code },
  });
}

export function grant_consent(payload: {
  purpose: string;
  notice_version: string;
  guardian_phone?: string;
}): Promise<{ ok: true }> {
  return http_request<{ ok: true }>('/users/me/consents', {
    method: 'POST',
    body: payload,
  });
}

export function withdraw_consent(payload: {
  purpose: string;
  notice_version: string;
}): Promise<{ ok: true }> {
  return http_request<{ ok: true }>('/users/me/consents', {
    method: 'DELETE',
    body: payload,
  });
}
