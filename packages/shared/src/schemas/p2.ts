import { z } from 'zod';

export const MEAL_TYPES = ['breakfast', 'lunch', 'dinner'] as const;
export type MealType = (typeof MEAL_TYPES)[number];
export const meal_type_schema = z.enum(MEAL_TYPES);

export const TICKET_CATEGORIES = [
  'food',
  'hygiene',
  'room',
  'utility',
  'billing',
  'safety',
  'other',
] as const;
export type TicketCategory = (typeof TICKET_CATEGORIES)[number];
export const ticket_category_schema = z.enum(TICKET_CATEGORIES);

export const TICKET_STATUSES = ['open', 'acknowledged', 'resolved', 'closed'] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];
export const ticket_status_schema = z.enum(TICKET_STATUSES);

export const iso_date_schema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD in Asia/Kolkata')
  .refine((val) => {
    const parts = val.split('-');
    const y = Number(parts[0]);
    const m = Number(parts[1]);
    const d = Number(parts[2]);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
  }, 'Invalid calendar date');

export const time_hhmm_schema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Time must be HH:MM (24-hour)');

export const non_negative_paise_schema = z.number().int().min(0).max(100_000_000);

export const meal_plan_create_schema = z.object({
  name: z.string().trim().min(2).max(100),
  meal_types: z.array(meal_type_schema).min(1).max(3),
  monthly_price_paise: non_negative_paise_schema,
  skip_credit_paise: non_negative_paise_schema,
  min_skip_days: z.number().int().min(1).max(31).default(1),
  extra_price_paise: non_negative_paise_schema.default(0),
});

export const plan_subscription_create_schema = z.object({
  membership_id: z.string().uuid(),
  meal_plan_id: z.string().uuid(),
  starts_on: iso_date_schema,
});

export const meal_cutoff_item_schema = z.object({
  meal_type: meal_type_schema,
  cutoff_time: time_hhmm_schema,
  day_offset: z.number().int().min(-2).max(0).default(0),
});

export const meal_cutoff_put_schema = z.object({
  cutoffs: z.array(meal_cutoff_item_schema).min(1).max(3),
});

export const menu_put_schema = z.object({
  menu_date: iso_date_schema,
  meal_type: meal_type_schema,
  items: z.array(z.string().trim().min(1).max(120)).min(1).max(30),
});

export const meal_skip_create_schema = z.object({
  dates: z.array(iso_date_schema).min(1).max(31),
  meal_types: z.array(meal_type_schema).min(1).max(3),
});

export const extra_order_create_schema = z.object({
  meal_date: iso_date_schema,
  meal_type: meal_type_schema,
  quantity: z.number().int().min(1).max(20),
});

export const meal_closure_create_schema = z.object({
  property_id: z.string().uuid(),
  closed_on: iso_date_schema,
  meal_type: meal_type_schema,
  reason: z.string().trim().max(240).optional(),
});

export const delivery_patch_schema = z.object({
  delivered: z.literal(true),
});

export const device_token_schema = z.object({
  token: z.string().trim().min(10).max(512),
  platform: z.enum(['android', 'ios']),
});

export const ticket_create_schema = z.object({
  business_id: z.string().uuid().optional().nullable(),
  category: ticket_category_schema,
  subject: z.string().trim().min(3).max(150),
  body: z.string().trim().min(1).max(4000),
  s3_key: z.string().trim().min(1).max(512).optional(),
});

export const ticket_message_create_schema = z.object({
  body: z.string().trim().min(1).max(4000),
  s3_key: z.string().trim().min(1).max(512).optional(),
});

export const ticket_patch_schema = z.object({
  status: ticket_status_schema,
});

export const notice_create_schema = z.object({
  property_id: z.string().uuid(),
  title: z.string().trim().min(2).max(150),
  body: z.string().trim().min(1).max(4000),
});
