import { http_request } from './http';

export type BusinessKind = 'mess' | 'pg' | 'hostel' | 'tiffin';
export type MembershipRole = 'owner' | 'staff' | 'member';
export type MembershipStatus = 'invited' | 'pending' | 'active' | 'on_notice' | 'left';

export interface Business {
  id: string;
  name: string;
  kind: BusinessKind;
  upi_id: string | null;
  verification_status: 'pending' | 'verified' | 'rejected';
  suspended: boolean;
}

export interface Property {
  id: string;
  business_id: string;
  name: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
  latitude: number | null;
  longitude: number | null;
}

export interface BusinessMembership {
  id: string;
  business_id: string;
  property_id: string | null;
  user_id: string;
  full_name: string | null;
  phone: string;
  role: MembershipRole;
  status: MembershipStatus;
  permissions: string[];
  delivery_address: string | null;
  joined_on: string | null;
}

export interface ImportJobRow {
  id: string;
  row_number: number;
  status: 'valid' | 'error' | 'imported';
  errors: string[];
  parsed_data: {
    full_name: string;
    phone: string;
    joined_on: string;
    opening_due_paise: string;
  };
}

export interface ImportJob {
  id: string;
  status: 'pending' | 'ready' | 'approved' | 'failed';
  source: string;
  s3_key: string | null;
  rows: ImportJobRow[];
}

export function create_business(payload: {
  name: string;
  kind: BusinessKind;
  referral_code?: string;
}): Promise<Business> {
  return http_request<Business>('/businesses', {
    method: 'POST',
    body: payload,
  });
}

export function get_business(business_id: string): Promise<Business> {
  return http_request<Business>(`/businesses/${encodeURIComponent(business_id)}`);
}

export function update_business(
  business_id: string,
  payload: { name?: string; upi_id?: string },
): Promise<Business> {
  return http_request<Business>(`/businesses/${encodeURIComponent(business_id)}`, {
    method: 'PATCH',
    body: payload,
  });
}

export function list_properties(business_id: string): Promise<Property[]> {
  return http_request<Property[]>(`/businesses/${encodeURIComponent(business_id)}/properties`);
}

export function create_property(
  business_id: string,
  payload: {
    name: string;
    address: string;
    city: string;
    state: string;
    pincode: string;
    latitude: number | null;
    longitude: number | null;
  },
): Promise<Property> {
  return http_request<Property>(`/businesses/${encodeURIComponent(business_id)}/properties`, {
    method: 'POST',
    body: payload,
  });
}

export function create_invite(
  business_id: string,
  payload: {
    property_id: string;
    phone: string;
    full_name: string;
    role: 'staff' | 'member';
    permissions?: string[];
  },
): Promise<{ membership_id: string; invite_url: string }> {
  return http_request<{ membership_id: string; invite_url: string }>(
    `/businesses/${encodeURIComponent(business_id)}/invites`,
    {
      method: 'POST',
      body: payload,
    },
  );
}

export function accept_invite(membership_id: string): Promise<BusinessMembership> {
  return http_request<BusinessMembership>(
    `/invites/${encodeURIComponent(membership_id)}/acceptances`,
    {
      method: 'POST',
      body: {},
    },
  );
}

export function create_join_request(property_id: string): Promise<BusinessMembership> {
  return http_request<BusinessMembership>('/join-requests', {
    method: 'POST',
    body: { property_id },
  });
}

export function list_memberships(
  business_id: string,
  filters?: { status?: MembershipStatus; role?: MembershipRole },
): Promise<BusinessMembership[]> {
  const qs = new URLSearchParams();
  if (filters?.status) qs.set('status', filters.status);
  if (filters?.role) qs.set('role', filters.role);
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return http_request<BusinessMembership[]>(
    `/businesses/${encodeURIComponent(business_id)}/memberships${suffix}`,
  );
}

export function update_membership(
  business_id: string,
  membership_id: string,
  payload: {
    status?: MembershipStatus;
    permissions?: string[];
    delivery_address?: string;
  },
): Promise<BusinessMembership> {
  return http_request<BusinessMembership>(
    `/businesses/${encodeURIComponent(business_id)}/memberships/${encodeURIComponent(membership_id)}`,
    {
      method: 'PATCH',
      body: payload,
    },
  );
}

export function create_upload_url(
  business_id: string,
  payload: { content_type: string; size: number; kind: 'csv_import' },
): Promise<{ upload_url: string; s3_key: string }> {
  return http_request<{ upload_url: string; s3_key: string }>(
    `/businesses/${encodeURIComponent(business_id)}/uploads`,
    {
      method: 'POST',
      body: payload,
    },
  );
}

export function create_import_job(
  business_id: string,
  payload: { source: 'csv'; s3_key: string },
): Promise<ImportJob> {
  return http_request<ImportJob>(`/businesses/${encodeURIComponent(business_id)}/import-jobs`, {
    method: 'POST',
    body: payload,
  });
}

export function get_import_job(business_id: string, job_id: string): Promise<ImportJob> {
  return http_request<ImportJob>(
    `/businesses/${encodeURIComponent(business_id)}/import-jobs/${encodeURIComponent(job_id)}`,
  );
}

export function update_import_job_row(
  business_id: string,
  job_id: string,
  row_id: string,
  payload: {
    parsed_data: {
      full_name: string;
      phone: string;
      joined_on: string;
      opening_due_rupees?: string;
      opening_due_paise?: string;
    };
    status: 'valid' | 'error';
  },
): Promise<ImportJobRow> {
  return http_request<ImportJobRow>(
    `/businesses/${encodeURIComponent(business_id)}/import-jobs/${encodeURIComponent(job_id)}/rows/${encodeURIComponent(row_id)}`,
    {
      method: 'PATCH',
      body: payload,
    },
  );
}

export function approve_import_job(
  business_id: string,
  job_id: string,
): Promise<{ imported_count: number }> {
  return http_request<{ imported_count: number }>(
    `/businesses/${encodeURIComponent(business_id)}/import-jobs/${encodeURIComponent(job_id)}/approvals`,
    {
      method: 'POST',
      body: {},
    },
  );
}
