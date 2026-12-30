import { z } from 'zod';

const INDIAN_MOBILE_10 = /^[6-9]\d{9}$/;
const INDIAN_MOBILE_E164 = /^\+91[6-9]\d{9}$/;
const RUPEES_TEXT = /^\d+(?:\.\d{1,2})?$/;

export function normalize_indian_phone(raw: string): string {
  const cleaned = raw.trim().replace(/[\s-]/g, '');
  if (INDIAN_MOBILE_E164.test(cleaned)) {
    return cleaned;
  }
  if (INDIAN_MOBILE_10.test(cleaned)) {
    return `+91${cleaned}`;
  }
  return cleaned;
}

export const phone_schema = z
  .string()
  .trim()
  .transform(normalize_indian_phone)
  .refine((val) => INDIAN_MOBILE_E164.test(val), {
    message: 'Enter a valid 10-digit Indian mobile number (+91).',
  });

export const otp_code_schema = z
  .string()
  .trim()
  .regex(/^\d{6}$/, 'OTP must be 6 digits.');

export const password_schema = z
  .string()
  .min(10, 'Password must be at least 10 characters.')
  .max(128, 'Password is too long.');

export const pincode_schema = z
  .string()
  .trim()
  .regex(/^[1-9]\d{5}$/, 'Enter a valid 6-digit Indian pincode.');

export const upi_id_schema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9._-]{2,64}@[a-z0-9]{2,32}$/, 'Enter a valid UPI ID (e.g. name@bank).');

export const coordinates_schema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});

export const business_kind_schema = z.enum(['mess', 'pg', 'both']);
export const membership_role_schema = z.enum(['owner', 'staff', 'member']);
export const membership_status_schema = z.enum([
  'invited',
  'pending',
  'active',
  'on_notice',
  'left',
]);

export const permission_schema = z.enum([
  'menu:write',
  'kitchen:read',
  'delivery:write',
  'members:write',
  'payments:record',
  'billing:write',
  'reports:read',
]);

export const staff_allowed_permission_schema = z.enum([
  'menu:write',
  'kitchen:read',
  'delivery:write',
  'members:write',
  'payments:record',
]);

export const business_create_schema = z.object({
  name: z.string().trim().min(2).max(120),
  kind: business_kind_schema,
  referral_code: z.string().trim().min(4).max(12).optional(),
});

export const business_update_schema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    upi_id: upi_id_schema.nullable().optional(),
  })
  .refine((val) => val.name !== undefined || val.upi_id !== undefined, {
    message: 'Provide at least one field to update.',
  });

export const property_create_schema = z.object({
  name: z.string().trim().min(2).max(120),
  address: z.string().trim().min(5).max(500),
  city: z.string().trim().min(2).max(80),
  state: z.string().trim().min(2).max(80),
  pincode: pincode_schema,
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});

export const invite_create_schema = z
  .object({
    property_id: z.string().uuid(),
    phone: phone_schema,
    full_name: z.string().trim().min(2).max(100),
    role: z.enum(['staff', 'member']),
    permissions: z.array(permission_schema).default([]),
  })
  .superRefine((val, ctx) => {
    if (val.role === 'member' && val.permissions.length > 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['permissions'],
        message: 'Members cannot hold staff permissions.',
      });
    }
    if (
      val.role === 'staff' &&
      (val.permissions.includes('billing:write') || val.permissions.includes('reports:read'))
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['permissions'],
        message: 'Staff cannot receive billing:write or reports:read permissions.',
      });
    }
  });

export function parse_rupees_to_paise(raw: string | number): bigint {
  const text = typeof raw === 'number' ? raw.toString() : raw.trim();
  const normalized = text === '' ? '0' : text;
  if (!RUPEES_TEXT.test(normalized)) {
    throw new RangeError('Invalid rupees amount; expected non-negative decimal with <= 2 digits.');
  }
  const [whole_part = '0', frac_part = ''] = normalized.split('.');
  const paise_part = frac_part.padEnd(2, '0');
  return BigInt(whole_part) * 100n + BigInt(paise_part);
}

export const csv_import_row_schema = z
  .object({
    full_name: z.string().trim().min(2).max(100),
    phone: phone_schema,
    joined_on: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'joined_on must be YYYY-MM-DD.'),
    opening_due_rupees: z.union([z.string(), z.number()]).default('0'),
  })
  .transform((row, ctx) => {
    try {
      const opening_due_paise = parse_rupees_to_paise(row.opening_due_rupees);
      return {
        full_name: row.full_name,
        phone: row.phone,
        joined_on: row.joined_on,
        opening_due_paise: opening_due_paise.toString(),
      };
    } catch {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['opening_due_rupees'],
        message: 'opening_due_rupees must be a non-negative amount.',
      });
      return z.NEVER;
    }
  });

export const admin_phone_change_schema = z.object({
  phone: phone_schema,
  reason: z.string().trim().min(5).max(500),
});

export const consent_purpose_schema = z.enum(['terms', 'whatsapp', 'location', 'guardian']);
