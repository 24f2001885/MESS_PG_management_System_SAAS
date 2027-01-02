import { http_request } from './http';

export type MealType = 'breakfast' | 'lunch' | 'dinner';

export interface MealPlan {
  id: string;
  business_id: string;
  name: string;
  meal_types: MealType[];
  monthly_price_paise: string | number;
  skip_credit_paise: string | number;
  min_skip_days: number;
  extra_price_paise: string | number;
  created_at?: string;
}

export interface PlanSubscription {
  id: string;
  business_id: string;
  membership_id: string;
  meal_plan_id: string;
  starts_on: string;
  ends_on: string | null;
}

export interface MealCutoff {
  meal_type: MealType;
  cutoff_time: string; // HH:mm in IST
  day_offset: number; // -2..0
}

export interface MenuEntry {
  id?: string;
  property_id: string;
  menu_date: string;
  meal_type: MealType;
  items: string[];
}

export interface ExtraOrder {
  id: string;
  meal_date: string;
  meal_type: MealType;
  quantity: number;
  unit_price_paise: string | number;
  total_price_paise: string | number;
}

export interface MemberMeal {
  date: string;
  meal_type: MealType;
  items: string[];
  skip_id: string | null;
  cutoff_at: string;
  closed: boolean;
  extra_price_paise: string | number;
  extra_orders: ExtraOrder[];
}

export interface MealSkipResponse {
  accepted: Array<{ id: string; date: string; meal_type: MealType }>;
  rejected: Array<{ date: string; meal_type: MealType; code: string }>;
}

export interface KitchenCount {
  regular: number;
  skipped: number;
  extra: number;
  total: number;
}

export interface DeliveryItem {
  id: string;
  membership_id: string;
  member_name: string;
  delivery_address: string | null;
  box_count: number;
  delivered: boolean;
  delivered_at: string | null;
}

export function list_meal_plans(business_id: string): Promise<MealPlan[]> {
  return http_request<MealPlan[]>(`/businesses/${encodeURIComponent(business_id)}/meal-plans`);
}

export function create_meal_plan(
  business_id: string,
  payload: {
    name: string;
    meal_types: MealType[];
    monthly_price_paise: number;
    skip_credit_paise: number;
    min_skip_days: number;
    extra_price_paise: number;
  },
): Promise<MealPlan> {
  return http_request<MealPlan>(`/businesses/${encodeURIComponent(business_id)}/meal-plans`, {
    method: 'POST',
    body: payload,
  });
}

export function create_plan_subscription(
  business_id: string,
  payload: {
    membership_id: string;
    meal_plan_id: string;
    starts_on: string;
  },
): Promise<PlanSubscription> {
  return http_request<PlanSubscription>(
    `/businesses/${encodeURIComponent(business_id)}/plan-subscriptions`,
    {
      method: 'POST',
      body: payload,
    },
  );
}

export function put_meal_cutoffs(
  business_id: string,
  property_id: string,
  cutoffs: MealCutoff[],
): Promise<MealCutoff[]> {
  return http_request<MealCutoff[]>(
    `/businesses/${encodeURIComponent(business_id)}/properties/${encodeURIComponent(property_id)}/meal-cutoffs`,
    {
      method: 'PUT',
      body: { cutoffs },
    },
  );
}

export function get_menus(
  business_id: string,
  property_id: string,
  params: { from: string; to: string },
): Promise<MenuEntry[]> {
  const qs = new URLSearchParams(params).toString();
  return http_request<MenuEntry[]>(
    `/businesses/${encodeURIComponent(business_id)}/properties/${encodeURIComponent(property_id)}/menus?${qs}`,
  );
}

export function put_menu(
  business_id: string,
  property_id: string,
  payload: { menu_date: string; meal_type: MealType; items: string[] },
): Promise<MenuEntry> {
  return http_request<MenuEntry>(
    `/businesses/${encodeURIComponent(business_id)}/properties/${encodeURIComponent(property_id)}/menus`,
    {
      method: 'PUT',
      body: payload,
    },
  );
}

export function get_member_meals(
  membership_id: string,
  params: { from: string; to: string },
): Promise<MemberMeal[]> {
  const qs = new URLSearchParams(params).toString();
  return http_request<MemberMeal[]>(
    `/memberships/${encodeURIComponent(membership_id)}/meals?${qs}`,
  );
}

export function create_meal_skips(
  membership_id: string,
  payload: { dates: string[]; meal_types: MealType[] },
): Promise<MealSkipResponse> {
  return http_request<MealSkipResponse>(
    `/memberships/${encodeURIComponent(membership_id)}/meal-skips`,
    {
      method: 'POST',
      body: payload,
    },
  );
}

export function delete_meal_skip(membership_id: string, skip_id: string): Promise<void> {
  return http_request<void>(
    `/memberships/${encodeURIComponent(membership_id)}/meal-skips/${encodeURIComponent(skip_id)}`,
    {
      method: 'DELETE',
    },
  );
}

export function create_extra_order(
  membership_id: string,
  payload: { meal_date: string; meal_type: MealType; quantity: number },
): Promise<ExtraOrder> {
  return http_request<ExtraOrder>(
    `/memberships/${encodeURIComponent(membership_id)}/extra-orders`,
    {
      method: 'POST',
      body: payload,
    },
  );
}

export function delete_extra_order(membership_id: string, order_id: string): Promise<void> {
  return http_request<void>(
    `/memberships/${encodeURIComponent(membership_id)}/extra-orders/${encodeURIComponent(order_id)}`,
    {
      method: 'DELETE',
    },
  );
}

export function create_meal_closure(
  business_id: string,
  payload: { property_id: string; closed_on: string; meal_type: MealType; reason?: string },
): Promise<{ id: string }> {
  return http_request<{ id: string }>(
    `/businesses/${encodeURIComponent(business_id)}/meal-closures`,
    {
      method: 'POST',
      body: payload,
    },
  );
}

export function get_kitchen_counts(
  business_id: string,
  params: { property_id: string; date: string; meal_type: MealType },
): Promise<KitchenCount> {
  const qs = new URLSearchParams(params).toString();
  return http_request<KitchenCount>(
    `/businesses/${encodeURIComponent(business_id)}/kitchen-counts?${qs}`,
  );
}

export function list_deliveries(
  business_id: string,
  params: { property_id: string; date: string; meal_type: MealType },
): Promise<DeliveryItem[]> {
  const qs = new URLSearchParams(params).toString();
  return http_request<DeliveryItem[]>(
    `/businesses/${encodeURIComponent(business_id)}/deliveries?${qs}`,
  );
}

export function mark_delivery_delivered(
  business_id: string,
  delivery_id: string,
  delivered = true,
): Promise<DeliveryItem> {
  return http_request<DeliveryItem>(
    `/businesses/${encodeURIComponent(business_id)}/deliveries/${encodeURIComponent(delivery_id)}`,
    {
      method: 'PATCH',
      body: { delivered },
    },
  );
}
