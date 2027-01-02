import { http_request } from './http';

export type TicketCategory =
  'food' | 'hygiene' | 'room' | 'utility' | 'billing' | 'safety' | 'other';

export type TicketStatus = 'open' | 'acknowledged' | 'resolved' | 'closed';

export interface TicketMessage {
  id: string;
  ticket_id: string;
  sender_user_id: string;
  sender_name?: string;
  body: string;
  s3_key?: string | null;
  created_at: string;
}

export interface Ticket {
  id: string;
  business_id: string | null;
  creator_user_id: string;
  category: TicketCategory;
  subject: string;
  body: string;
  status: TicketStatus;
  urgent?: boolean;
  messages?: TicketMessage[];
  created_at: string;
  updated_at: string;
}

export interface Notice {
  id: string;
  business_id: string;
  property_id: string;
  title: string;
  body: string;
  created_at: string;
}

export function register_device_token(payload: {
  token: string;
  platform: 'ios' | 'android' | 'web';
}): Promise<{ ok: true }> {
  return http_request<{ ok: true }>('/users/me/device-tokens', {
    method: 'POST',
    body: payload,
  });
}

export function list_tickets(params?: {
  status?: TicketStatus;
  business_id?: string;
}): Promise<Ticket[]> {
  const qs = new URLSearchParams();
  if (params?.status) qs.set('status', params.status);
  if (params?.business_id) qs.set('business_id', params.business_id);
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return http_request<Ticket[]>(`/tickets${suffix}`);
}

export function create_ticket(payload: {
  business_id?: string | null;
  category: TicketCategory;
  subject: string;
  body: string;
}): Promise<Ticket> {
  return http_request<Ticket>('/tickets', {
    method: 'POST',
    body: payload,
  });
}

export function get_ticket(ticket_id: string): Promise<Ticket> {
  return http_request<Ticket>(`/tickets/${encodeURIComponent(ticket_id)}`);
}

export function post_ticket_message(
  ticket_id: string,
  payload: { body: string; s3_key?: string },
): Promise<TicketMessage> {
  return http_request<TicketMessage>(`/tickets/${encodeURIComponent(ticket_id)}/messages`, {
    method: 'POST',
    body: payload,
  });
}

export function update_ticket_status(ticket_id: string, status: TicketStatus): Promise<Ticket> {
  return http_request<Ticket>(`/tickets/${encodeURIComponent(ticket_id)}`, {
    method: 'PATCH',
    body: { status },
  });
}

export function list_notices(business_id: string, property_id?: string): Promise<Notice[]> {
  const suffix = property_id ? `?property_id=${encodeURIComponent(property_id)}` : '';
  return http_request<Notice[]>(`/businesses/${encodeURIComponent(business_id)}/notices${suffix}`);
}

export function create_notice(
  business_id: string,
  payload: { property_id: string; title: string; body: string },
): Promise<Notice> {
  return http_request<Notice>(`/businesses/${encodeURIComponent(business_id)}/notices`, {
    method: 'POST',
    body: payload,
  });
}
