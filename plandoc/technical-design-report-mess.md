# TECHNICAL DESIGN REPORT: MessMate

Version 1.3 · 26 December 2026 · Based on PDR 1.3 (mobile app for all mess/PG operations; minimal Next.js web strictly for Platform Admin, public read-only discovery, owner subscription checkout & legal pages). v1.3 adds invite acceptance and admin phone-number change endpoints, nullable `memberships.property_id` for pre-property owners, and deferred posting of CSV import opening dues until P3. Items marked _(default)_ are design choices the PDR did not fix.

## 1. Introduction & Conventions

**Runtime:** Node.js 24 LTS, TypeScript 5 (`strict`), NestJS (API and worker), Next.js (platform web: admin, public discovery, owner subscription checkout & legal pages only — zero mess/PG ops), React Native with Expo (Android and iOS app for all mess/PG work), PostgreSQL 17 + PostGIS, Valkey 8 (BullMQ queues, a Redis-compatible store). Exact versions are pinned in the lockfile at P0/M1.

**Naming**

- Variables and functions: `snake_case`. This differs from the usual TypeScript style and is deliberate, to match the database. Framework and library names (`useState`, `onModuleInit`) keep their own form.
- Classes, types and React components: `PascalCase`.
- Endpoints: plural nouns under `/api/v1`, path words in `kebab-case`, JSON keys in `snake_case`.
- Tables: plural `snake_case`. Files: `kebab-case`. Environment variables: `UPPER_SNAKE_CASE`.

**Data rules**

- Money is `BIGINT` paise, never floating point.
- Timestamps are `TIMESTAMPTZ` in UTC. Business dates (meal date, billing period) are `DATE` in `Asia/Kolkata`.
- IDs are UUIDv7. Enumerations are `TEXT` with a `CHECK`.

**Linting:** ESLint (with `@typescript-eslint/naming-convention` enforcing the above), Prettier, `tsc --noEmit`; all block merges.

## 2. System Architecture

```mermaid
flowchart LR
  A[Android and iOS app - Mess/PG ops] --> L[Load balancer]
  W[Next.js web - Admin/Discovery/Plans] --> L
  L --> API[NestJS API]
  API --> DB[(PostgreSQL + PostGIS)]
  API --> Q[(Valkey queues)]
  Q --> WK[NestJS worker]
  WK --> DB
  WK --> X[FCM, WhatsApp, MSG91, Vision]
  API --> S3[(S3)]
  R[Razorpay and WhatsApp webhooks] --> L
```

**Repository (monorepo, pnpm)** _(default)_: `apps/api`, `apps/worker`, `apps/web` (Admin, public discovery, owner subscription checkout & legal pages only — no mess/PG ops), `apps/mobile` (all mess/PG operations + in-app discovery), `packages/shared` (types, validation schemas, money helpers, design tokens, locales), `infra`.

**API modules:** auth, businesses, members, meals, stays, billing, payments, tickets, reviews, messaging, discovery, imports, subscriptions, referrals, admin.

**End-to-end flow (meal skip)**

1. The app or WhatsApp webhook calls the same `meal_service.create_skip`.
2. The guard checks token and membership; the service checks the cutoff using server time.
3. A transaction writes `meal_skips` and an `outbox_events` row.
4. The worker reads the outbox, updates the headcount cache and sends notifications.

The outbox means a notification is not lost if the process stops after saving.

**Tenancy:** every owner-owned row carries `business_id`. Services require it, and PostgreSQL row-level security enforces it using `app.business_id` set per transaction. Member queries are also filtered by `membership_id`.

**Containers:** `api`, `worker`, `web`, `postgres`, `valkey`. API and worker share one image with different commands.

## 3. Flagship Feature: Billing and Ledger Engine

This is the hardest part: meals, skips, rent, utilities, part months, cash and online money must produce one correct, explainable bill.

### 3.1 Principles

- The ledger is append-only. A balance is the sum of entries; nothing is edited or deleted.
- One invoice per membership per period (database unique constraint).
- Every invoice line stores how it was calculated.
- Plan prices are copied onto the subscription, so a price change never rewrites past bills.

### 3.2 Algorithm: `generate_invoice(membership_id, period_start, period_end)`

1. Lock the membership row. If an issued invoice exists for the period, return it.
2. **Meal plan:** `active_days` = days the plan was active. `base = floor(monthly_price_paise × active_days / days_in_period)`.
3. **Skip credit:** group `meal_skips` by meal type into runs of consecutive dates. A run counts only if its length ≥ `min_skip_days` (1 means every skip). `credit = counted_skips × skip_credit_paise`, capped at `base`.
4. **Extras:** sum delivered `extra_orders` at their stored price.
5. **Rent:** for each `stays` row overlapping the period, pro-rate by occupied days. A bed transfer creates two stays, so two lines.
6. **Utilities:** take the member's row from `utility_shares`.
7. **Adjustments:** add pending discounts and charges from `adjustments`.
8. `total = sum(lines)`. Apply available advance credit: `applied = min(credit_balance, max(total, 0))`.
9. Save as `draft`. The owner reviews, then `issue` posts one `charge` ledger entry and queues the notice.

**Utility split:** each resident's weight is occupied days. Give `floor(total × weight / sum_weights)` to each, then hand out remaining paise one at a time by largest remainder, ties by `membership_id`. Shares always add to the total.

### 3.3 Payment application

`record_payment` runs in one transaction: insert `payments` (unique `idempotency_key`), post a `payment` ledger entry, allocate to the oldest unpaid invoices, and keep any excess as advance. A reversal posts an opposite entry and reopens the invoices.

### 3.4 Payment modes

| Mode         | Confirmation                                                            |
| ------------ | ----------------------------------------------------------------------- |
| `gateway`    | Signed Razorpay webhook; split settlement to the owner's linked account |
| `direct_upi` | UPI link to the owner's ID; the owner confirms receipt                  |
| `cash`       | Owner or permitted staff marks it received                              |

A screenshot or an app redirect is never proof of payment.

### 3.5 Edge cases

| Case                       | Behaviour                                                                                                                                                               |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Joins or leaves mid-month  | Pro-rata; leaving triggers a final invoice with deposit settlement                                                                                                      |
| Skip at the cutoff instant | Accepted only if `server_time < cutoff_at`                                                                                                                              |
| Owner closes the kitchen   | `meal_closures` credits everyone; no member skip needed                                                                                                                 |
| Error found after issue    | Add an adjustment, or void an unpaid invoice and regenerate                                                                                                             |
| Duplicate webhook          | Unique `provider_event_id`; second delivery does nothing                                                                                                                |
| Partial payment            | Invoice becomes `partially_paid`                                                                                                                                        |
| Opening dues from import   | Saved on `import_rows.parsed_data` (`opening_due_paise`) during P1 CSV import and held until P3, when they are posted to `ledger_entries` with `entry_type = 'opening'` |

## 4. Database Design

Every table has `id (UUID, Primary Key)`, `created_at (TIMESTAMPTZ, Not Null, Default now())` and `updated_at (TIMESTAMPTZ, Not Null, Default now())`; these are not repeated. "FK" means Foreign Key. Columns are Not Null unless marked Null.

### Identity and business

- `users`
  - `phone` (VARCHAR(15), Unique)
  - `full_name` (VARCHAR(100))
  - `email` (CITEXT, Null, Unique)
  - `password_hash` (TEXT, Null)
  - `language` (VARCHAR(5), Default 'en')
  - `date_of_birth` (DATE, Null)
  - `is_platform_admin` (BOOLEAN, Default false)
  - `deleted_at` (TIMESTAMPTZ, Null)
- `otp_requests`
  - `phone` (VARCHAR(15), Indexed)
  - `code_hash` (TEXT)
  - `expires_at` (TIMESTAMPTZ)
  - `attempts` (SMALLINT, Default 0)
  - `consumed_at` (TIMESTAMPTZ, Null)
- `sessions`
  - `user_id` (UUID, FK → users.id)
  - `refresh_token_hash` (TEXT, Unique)
  - `family_id` (UUID)
  - `device_name` (VARCHAR(100), Null)
  - `expires_at` (TIMESTAMPTZ)
  - `revoked_at` (TIMESTAMPTZ, Null)
- `device_tokens`
  - `user_id` (UUID, FK → users.id)
  - `token` (TEXT, Unique)
  - `platform` (TEXT: android, ios)
- `consents`
  - `user_id` (UUID, FK → users.id)
  - `purpose` (TEXT: terms, whatsapp, location, guardian)
  - `notice_version` (VARCHAR(20))
  - `guardian_phone` (VARCHAR(15), Null)
  - `granted_at` (TIMESTAMPTZ)
  - `withdrawn_at` (TIMESTAMPTZ, Null)
- `businesses`
  - `owner_id` (UUID, FK → users.id)
  - `name` (VARCHAR(120))
  - `kind` (TEXT: mess, pg, both)
  - `upi_id` (VARCHAR(100), Null)
  - `gateway_account_id` (VARCHAR(100), Null)
  - `verification_status` (TEXT: pending, verified, rejected)
- `properties`
  - `business_id` (UUID, FK → businesses.id)
  - `name` (VARCHAR(120))
  - `address` (TEXT)
  - `city` (VARCHAR(80), Indexed)
  - `state` (VARCHAR(80))
  - `pincode` (CHAR(6))
  - `location` (GEOGRAPHY(Point,4326), GiST index)
- `memberships`
  - `business_id` (UUID, FK → businesses.id)
  - `property_id` (UUID, Null, FK → properties.id; Null permitted only for `owner` memberships before a property is added)
  - `user_id` (UUID, FK → users.id)
  - `role` (TEXT: owner, staff, member)
  - `permissions` (TEXT[], Default '{}')
  - `status` (TEXT: invited, pending, active, on_notice, left)
  - `joined_on` (DATE, Null)
  - `left_on` (DATE, Null)
  - `delivery_address` (TEXT, Null)
  - Check (`role = 'owner' OR property_id IS NOT NULL`)
  - Unique (`property_id`, `user_id`, `role`) where `property_id IS NOT NULL`
  - Unique (`business_id`, `user_id`, `role`) where `property_id IS NULL`

### Meals

- `meal_plans`
  - `business_id` (UUID, FK → businesses.id)
  - `name` (VARCHAR(80))
  - `meal_types` (TEXT[]: breakfast, lunch, dinner)
  - `monthly_price_paise` (BIGINT, ≥ 0)
  - `skip_credit_paise` (BIGINT, ≥ 0)
  - `min_skip_days` (SMALLINT, Default 1)
  - `is_active` (BOOLEAN)
- `plan_subscriptions`
  - `business_id` (UUID, FK → businesses.id)
  - `membership_id` (UUID, FK → memberships.id)
  - `meal_plan_id` (UUID, FK → meal_plans.id)
  - `price_paise` (BIGINT)
  - `skip_credit_paise` (BIGINT)
  - `min_skip_days` (SMALLINT)
  - `starts_on` (DATE)
  - `ends_on` (DATE, Null)
- `meal_cutoffs`
  - `property_id` (UUID, FK → properties.id)
  - `meal_type` (TEXT)
  - `cutoff_time` (TIME)
  - `day_offset` (SMALLINT, Default 0)
  - Unique (property_id, meal_type)
- `menus`
  - `property_id` (UUID, FK → properties.id)
  - `menu_date` (DATE)
  - `meal_type` (TEXT)
  - `items` (TEXT[])
  - Unique (property_id, menu_date, meal_type)
- `meal_skips`
  - `membership_id` (UUID, FK → memberships.id)
  - `meal_date` (DATE)
  - `meal_type` (TEXT)
  - `source` (TEXT: app, whatsapp, owner)
  - `cancelled_at` (TIMESTAMPTZ, Null)
  - Unique (membership_id, meal_date, meal_type)
- `meal_closures`
  - `property_id` (UUID, FK → properties.id)
  - `closed_on` (DATE)
  - `meal_type` (TEXT)
  - `reason` (TEXT, Null)
- `extra_orders`
  - `membership_id` (UUID, FK → memberships.id)
  - `meal_date` (DATE)
  - `meal_type` (TEXT)
  - `quantity` (SMALLINT, > 0)
  - `unit_price_paise` (BIGINT)
  - `status` (TEXT: placed, delivered, cancelled)
- `deliveries`
  - `membership_id` (UUID, FK → memberships.id)
  - `meal_date` (DATE)
  - `meal_type` (TEXT)
  - `delivered_at` (TIMESTAMPTZ, Null)
  - `delivered_by` (UUID, Null, FK → users.id)

### PG

- `rooms`
  - `property_id` (UUID, FK → properties.id)
  - `room_number` (VARCHAR(20))
  - `floor` (SMALLINT)
  - `gender_preference` (TEXT: male, female, any)
  - Unique (property_id, room_number)
- `beds`
  - `room_id` (UUID, FK → rooms.id)
  - `label` (VARCHAR(10))
  - `monthly_rent_paise` (BIGINT)
  - `status` (TEXT: vacant, reserved, occupied, on_notice)
- `stays`
  - `membership_id` (UUID, FK → memberships.id)
  - `bed_id` (UUID, FK → beds.id)
  - `rent_paise` (BIGINT)
  - `starts_on` (DATE)
  - `ends_on` (DATE, Null)
  - `notice_given_on` (DATE, Null)
  - `agreement_accepted_at` (TIMESTAMPTZ, Null)
  - `police_verification_status` (TEXT: not_started, submitted, verified)
  - Exclusion constraint: no overlapping date ranges for one bed
- `deposits`
  - `stay_id` (UUID, FK → stays.id)
  - `entry_type` (TEXT: received, deducted, refunded)
  - `amount_paise` (BIGINT, > 0)
  - `reason` (TEXT, Null)
- `documents`
  - `membership_id` (UUID, FK → memberships.id)
  - `kind` (TEXT: id_proof, agreement, photo)
  - `s3_key` (TEXT)
  - `id_last4` (CHAR(4), Null)
  - `delete_after` (DATE, Null)
- `utility_bills`
  - `property_id` (UUID, FK → properties.id)
  - `room_id` (UUID, Null, FK → rooms.id)
  - `period_start` (DATE)
  - `period_end` (DATE)
  - `amount_paise` (BIGINT)
- `utility_shares`
  - `utility_bill_id` (UUID, FK → utility_bills.id)
  - `membership_id` (UUID, FK → memberships.id)
  - `amount_paise` (BIGINT)

### Money

All tables below carry `business_id (UUID, FK → businesses.id)`.

- `invoices`
  - `membership_id` (UUID, FK → memberships.id)
  - `period_start` (DATE)
  - `period_end` (DATE)
  - `total_paise` (BIGINT)
  - `paid_paise` (BIGINT, Default 0)
  - `due_on` (DATE)
  - `status` (TEXT: draft, issued, partially_paid, paid, void, disputed)
  - Unique (membership_id, period_start) where status ≠ 'void'
- `invoice_lines`
  - `invoice_id` (UUID, FK → invoices.id)
  - `line_type` (TEXT: meal, skip_credit, extra, rent, utility, adjustment)
  - `description` (VARCHAR(200))
  - `amount_paise` (BIGINT)
  - `calculation` (JSONB)
- `adjustments`
  - `membership_id` (UUID, FK → memberships.id)
  - `amount_paise` (BIGINT)
  - `reason` (TEXT)
  - `invoice_id` (UUID, Null, FK → invoices.id)
- `payments`
  - `membership_id` (UUID, FK → memberships.id)
  - `amount_paise` (BIGINT, > 0)
  - `mode` (TEXT: gateway, direct_upi, cash)
  - `status` (TEXT: pending, confirmed, failed, reversed)
  - `provider_payment_id` (VARCHAR(100), Null, Unique)
  - `idempotency_key` (VARCHAR(80), Unique)
  - `confirmed_by` (UUID, Null, FK → users.id)
- `payment_allocations`
  - `payment_id` (UUID, FK → payments.id)
  - `invoice_id` (UUID, FK → invoices.id)
  - `amount_paise` (BIGINT)
- `ledger_entries`
  - `membership_id` (UUID, FK → memberships.id)
  - `entry_type` (TEXT: opening, charge, payment, reversal; `opening` entries are posted in P3 from opening dues saved during import)
  - `amount_paise` (BIGINT; positive means member owes)
  - `invoice_id` (UUID, Null, FK → invoices.id)
  - `payment_id` (UUID, Null, FK → payments.id)
- `expenses`
  - `property_id` (UUID, FK → properties.id)
  - `category` (VARCHAR(50))
  - `amount_paise` (BIGINT)
  - `spent_on` (DATE)

### Community, messaging, platform

- `tickets`
  - `business_id` (UUID, Null, FK → businesses.id; Null for platform support)
  - `created_by` (UUID, FK → users.id)
  - `category` (TEXT: food, hygiene, room, utility, billing, safety, other)
  - `subject` (VARCHAR(150))
  - `status` (TEXT: open, acknowledged, resolved, closed)
  - `is_urgent` (BOOLEAN)
  - `resolved_at` (TIMESTAMPTZ, Null)
- `ticket_messages`
  - `ticket_id` (UUID, FK → tickets.id)
  - `author_id` (UUID, FK → users.id)
  - `body` (TEXT)
  - `s3_key` (TEXT, Null)
- `reviews`
  - `property_id` (UUID, FK → properties.id)
  - `user_id` (UUID, FK → users.id)
  - `food`, `hygiene`, `value`, `behaviour`, `facilities` (SMALLINT, Null, 1–5 each)
  - `comment` (VARCHAR(1000), Null)
  - `owner_reply` (VARCHAR(1000), Null)
  - `status` (TEXT: published, reported, removed)
  - Unique (property_id, user_id)
- `notices`
  - `property_id` (UUID, FK → properties.id)
  - `title` (VARCHAR(150))
  - `body` (TEXT)
- `listings`
  - `property_id` (UUID, Unique, FK → properties.id)
  - `is_published` (BOOLEAN, Default false)
  - `price_from_paise` (BIGINT)
  - `food_type` (TEXT: veg, non_veg, both)
  - `offers_dabba` (BOOLEAN)
  - `vacant_beds` (SMALLINT)
  - `sponsored_until` (TIMESTAMPTZ, Null)
- `leads`
  - `listing_id` (UUID, FK → listings.id)
  - `user_id` (UUID, FK → users.id)
  - `share_phone` (BOOLEAN)
  - `status` (TEXT: new, contacted, joined, closed)
- `import_jobs`
  - `business_id` (UUID, FK → businesses.id)
  - `source` (TEXT: csv, photo, assisted)
  - `s3_key` (TEXT, Null)
  - `status` (TEXT: queued, extracted, in_review, awaiting_owner, imported, failed)
- `import_rows`
  - `import_job_id` (UUID, FK → import_jobs.id)
  - `raw_data` (JSONB)
  - `parsed_data` (JSONB, Null; includes `opening_due_paise` as integer paise ≥ 0 when supplied, retained for P3 ledger posting)
  - `status` (TEXT: pending, approved, rejected, imported)
  - `error` (TEXT, Null)
- `notifications`
  - `user_id` (UUID, FK → users.id)
  - `template` (VARCHAR(60))
  - `channel` (TEXT: push, whatsapp, sms, email)
  - `payload` (JSONB)
  - `status` (TEXT: queued, sent, delivered, failed)
  - `dedupe_key` (VARCHAR(150), Unique)
- `whatsapp_usage`
  - `business_id` (UUID, FK → businesses.id)
  - `month` (DATE)
  - `sent_count` (INTEGER)
  - Unique (business_id, month)
- `platform_plans`
  - `code` (VARCHAR(20), Unique)
  - `max_members` (INTEGER, Null)
  - `price_paise` (BIGINT)
  - `whatsapp_quota` (INTEGER)
  - `shows_ads` (BOOLEAN)
- `platform_subscriptions`
  - `business_id` (UUID, Unique, FK → businesses.id)
  - `plan_id` (UUID, FK → platform_plans.id)
  - `status` (TEXT: trial, active, overdue, warned, suspended, cancelled)
  - `billing_channel` (TEXT, Default 'web': web, apple_iap_fallback, manual)
  - `trial_ends_at` (TIMESTAMPTZ, Null)
  - `due_on` (DATE, Null)
  - `provider_subscription_id` (VARCHAR(100), Null)
- `platform_payments`
  - `subscription_id` (UUID, FK → platform_subscriptions.id)
  - `amount_paise` (BIGINT)
  - `provider_payment_id` (VARCHAR(100), Unique)
  - `paid_at` (TIMESTAMPTZ)
- `referrals`
  - `referrer_id` (UUID, FK → users.id)
  - `code` (VARCHAR(12))
  - `business_id` (UUID, Unique, FK → businesses.id)
  - `status` (TEXT: registered, qualified, rewarded, rejected)
- `rewards`
  - `referral_id` (UUID, FK → referrals.id)
  - `kind` (TEXT: ad_free, spin, cashback)
  - `amount_paise` (BIGINT, Null)
  - `expires_at` (TIMESTAMPTZ, Null)
  - `status` (TEXT: pending, issued, expired)
  - Unique (referral_id, kind)
- `ads`
  - `title` (VARCHAR(100))
  - `image_s3_key` (TEXT)
  - `target_url` (TEXT)
  - `city` (VARCHAR(80), Null)
  - `starts_at`, `ends_at` (TIMESTAMPTZ)
- `webhook_events`
  - `provider` (TEXT: razorpay, whatsapp)
  - `provider_event_id` (VARCHAR(150))
  - `payload` (JSONB)
  - `processed_at` (TIMESTAMPTZ, Null)
  - Unique (provider, provider_event_id)
- `outbox_events`
  - `event_type` (VARCHAR(60))
  - `payload` (JSONB)
  - `published_at` (TIMESTAMPTZ, Null)
- `audit_logs`
  - `actor_id` (UUID, Null, FK → users.id)
  - `business_id` (UUID, Null, FK → businesses.id)
  - `action` (VARCHAR(80))
  - `entity_type` (VARCHAR(50))
  - `entity_id` (UUID)
  - `changes` (JSONB)

## 5. REST API Design

Base `/api/v1`. `B` = `/businesses/{business_id}`. Success: `{ "data": …, "meta": {…} }`; errors: section 12. Lists accept `cursor` and `limit` (max 100). Money and order creation require an `Idempotency-Key` header. Auth is required unless marked public.

### Auth and profile

| Method and path                       | Request                                      | Response `data`                                                                                                |
| ------------------------------------- | -------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| POST /auth/otp-requests (public)      | `{phone}`                                    | `{expires_in}`                                                                                                 |
| POST /auth/sessions (public)          | `{phone, code, device_name}`                 | `{access_token, refresh_token, user}`                                                                          |
| POST /auth/password-sessions (public) | `{phone, password}`                          | same as above (verifies `min(1)` password against Argon2id hash so non-prod demo admin `demo@123` can sign in) |
| POST /auth/token-refreshes (public)   | `{refresh_token}`                            | new token pair                                                                                                 |
| DELETE /auth/sessions/current         | —                                            | 204                                                                                                            |
| GET, PATCH /users/me                  | `{full_name?, language?, password?}`         | user, memberships                                                                                              |
| DELETE /users/me                      | `{code}`                                     | `{deletion_due_on}`                                                                                            |
| POST /users/me/device-tokens          | `{token, platform}`                          | `{id}`                                                                                                         |
| POST, DELETE /users/me/consents       | `{purpose, notice_version, guardian_phone?}` | consent                                                                                                        |

### Business, members, imports

| Method and path                           | Request                                                      | Response `data`                                                                                                                      |
| ----------------------------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| POST /businesses                          | `{name, kind, referral_code?}`                               | business (also creates active `owner` membership with `property_id = null`)                                                          |
| GET, PATCH B                              | `{name?, upi_id?}`                                           | business                                                                                                                             |
| POST, GET B/properties                    | `{name, address, city, state, pincode, latitude, longitude}` | property                                                                                                                             |
| POST B/invites                            | `{property_id, phone, full_name, role, permissions?}`        | `{membership_id, invite_url}`                                                                                                        |
| POST /invites/{membership_id}/acceptances | `{}`                                                         | membership (`active`; caller must match invited `user_id` and `status = 'invited'`)                                                  |
| POST /join-requests                       | `{property_id}`                                              | membership (pending)                                                                                                                 |
| GET B/memberships                         | query `status, role`                                         | memberships                                                                                                                          |
| PATCH B/memberships/{id}                  | `{status?, permissions?, delivery_address?}`                 | membership                                                                                                                           |
| POST /memberships/{id}/leave-requests     | `{leave_on}`                                                 | `{status, estimated_balance_paise}`                                                                                                  |
| POST B/uploads                            | `{content_type, size, kind}`                                 | `{upload_url, s3_key}`                                                                                                               |
| POST B/import-jobs                        | `{source, s3_key?}`                                          | import job                                                                                                                           |
| GET B/import-jobs/{id}                    | —                                                            | job, rows                                                                                                                            |
| PATCH B/import-jobs/{id}/rows/{row_id}    | `{parsed_data, status}`                                      | row                                                                                                                                  |
| POST B/import-jobs/{id}/approvals         | `{}`                                                         | `{imported_count}` (creates memberships now; retains `opening_due_paise` on `import_rows` to post as `opening` ledger entries in P3) |

### Meals

| Method and path                               | Request                                                                     | Response `data`                                     |
| --------------------------------------------- | --------------------------------------------------------------------------- | --------------------------------------------------- |
| GET, POST B/meal-plans                        | `{name, meal_types, monthly_price_paise, skip_credit_paise, min_skip_days}` | plan                                                |
| POST B/plan-subscriptions                     | `{membership_id, meal_plan_id, starts_on}`                                  | subscription                                        |
| PUT B/properties/{id}/meal-cutoffs            | `{cutoffs:[{meal_type, cutoff_time, day_offset}]}`                          | cutoffs                                             |
| GET, PUT B/properties/{id}/menus              | query `from, to` / `{menu_date, meal_type, items}`                          | menus                                               |
| GET /memberships/{id}/meals                   | query `from, to`                                                            | days with menu, skip state, cutoff                  |
| POST /memberships/{id}/meal-skips             | `{dates:[], meal_types:[]}`                                                 | `{accepted:[], rejected:[{date, meal_type, code}]}` |
| DELETE /memberships/{id}/meal-skips/{skip_id} | —                                                                           | 204 before cutoff                                   |
| POST /memberships/{id}/extra-orders           | `{meal_date, meal_type, quantity}`                                          | order                                               |
| POST B/meal-closures                          | `{property_id, closed_on, meal_type, reason?}`                              | closure                                             |
| GET B/kitchen-counts                          | query `property_id, date, meal_type`                                        | `{regular, skipped, extra, total}`                  |
| GET B/deliveries                              | same query                                                                  | `[{id, name, address, quantity, delivered_at}]`     |
| PATCH B/deliveries/{id}                       | `{delivered: true}`                                                         | delivery                                            |

### PG

| Method and path                   | Request                                                           | Response `data`                    |
| --------------------------------- | ----------------------------------------------------------------- | ---------------------------------- |
| GET, POST B/rooms                 | `{property_id, room_number, floor, gender_preference}`            | rooms with beds                    |
| POST B/rooms/{id}/beds            | `{label, monthly_rent_paise}`                                     | bed                                |
| POST B/stays                      | `{membership_id, bed_id, starts_on, rent_paise}`                  | stay                               |
| POST B/stays/{id}/notices         | `{leave_on}`                                                      | stay                               |
| POST B/stays/{id}/checkouts       | `{ends_on, deductions:[{amount_paise, reason}]}`                  | `{final_invoice_id, refund_paise}` |
| POST B/stays/{id}/deposits        | `{entry_type, amount_paise, reason?}`                             | deposit entry                      |
| POST B/memberships/{id}/documents | `{kind, s3_key, id_last4?}`                                       | document                           |
| POST B/utility-bills              | `{property_id, room_id?, period_start, period_end, amount_paise}` | bill, shares                       |

### Billing and payments

| Method and path                     | Request                                           | Response `data`                                           |
| ----------------------------------- | ------------------------------------------------- | --------------------------------------------------------- |
| POST B/billing-runs                 | `{period_start, period_end, due_on}`              | `{job_id}`                                                |
| GET B/invoices                      | query `status, period_start`                      | invoices                                                  |
| GET /invoices/{id}                  | —                                                 | invoice, lines, payments                                  |
| POST B/invoices/{id}/issues         | `{}`                                              | issued invoice                                            |
| POST B/invoices/{id}/voids          | `{reason}`                                        | void invoice                                              |
| POST /invoices/{id}/disputes        | `{reason}`                                        | ticket                                                    |
| POST B/adjustments                  | `{membership_id, amount_paise, reason}`           | adjustment                                                |
| POST /invoices/{id}/payment-intents | `{mode, amount_paise}`                            | `{payment_id, checkout_url?, upi_url?}`                   |
| POST B/payments                     | `{membership_id, amount_paise, mode: "cash"}`     | payment                                                   |
| POST B/payments/{id}/confirmations  | `{received: true}`                                | payment                                                   |
| POST B/payments/{id}/reversals      | `{reason}`                                        | reversal                                                  |
| GET /memberships/{id}/ledger        | —                                                 | entries, balance                                          |
| GET, POST B/expenses                | `{property_id, category, amount_paise, spent_on}` | expense                                                   |
| GET B/reports/summary               | query `from, to`                                  | collections, dues, expenses, net, occupancy, joined, left |
| POST B/report-exports               | `{report, format: "csv" or "xlsx", from, to}`     | `{job_id}`                                                |
| GET /jobs/{id}                      | —                                                 | `{status, download_url?}`                                 |

### Tickets, community, discovery

| Method and path                       | Request                                                                          | Response `data`            |
| ------------------------------------- | -------------------------------------------------------------------------------- | -------------------------- |
| POST, GET /tickets                    | `{business_id?, category, subject, body}`                                        | ticket(s)                  |
| POST /tickets/{id}/messages           | `{body, s3_key?}`                                                                | message                    |
| PATCH /tickets/{id}                   | `{status}`                                                                       | ticket                     |
| GET, POST B/notices                   | `{property_id, title, body}`                                                     | notice                     |
| GET /properties/{id}/reviews (public) | —                                                                                | reviews, averages          |
| PUT /properties/{id}/reviews/me       | `{food, hygiene, value, behaviour?, facilities?, comment?}`                      | review                     |
| POST /reviews/{id}/replies            | `{owner_reply}`                                                                  | review                     |
| POST /reviews/{id}/reports            | `{reason}`                                                                       | 202                        |
| PUT B/properties/{id}/listing         | `{is_published, price_from_paise, food_type, offers_dabba}`                      | listing                    |
| GET /listings (public)                | query `latitude, longitude, radius_km, max_price_paise, food_type, kind, gender` | listings with `distance_m` |
| POST /listings/{id}/leads             | `{share_phone}`                                                                  | lead                       |
| GET, PATCH B/leads                    | `{status}`                                                                       | leads                      |
| GET /ads (public)                     | query `city, placement`                                                          | ads, empty if ad-free      |

### Platform and admin

| Method and path                          | Request                                      | Response `data`                                                                     |
| ---------------------------------------- | -------------------------------------------- | ----------------------------------------------------------------------------------- |
| GET /platform-plans (public)             | —                                            | plans                                                                               |
| GET B/subscription                       | —                                            | plan, status, usage                                                                 |
| POST B/subscription-checkouts (web only) | `{plan_code, autopay}`                       | `{checkout_url}`                                                                    |
| GET /users/me/referrals                  | —                                            | code, referrals, rewards                                                            |
| POST /rewards/{id}/spins                 | `{}`                                         | `{prize}`                                                                           |
| GET /admin/businesses                    | query `verification_status`                  | businesses                                                                          |
| PATCH /admin/businesses/{id}             | `{verification_status?, suspended?, reason}` | business                                                                            |
| PATCH /admin/users/{id}/phone            | `{phone, reason}`                            | user (checks `phone` uniqueness, revokes all active sessions, logs to `audit_logs`) |
| GET, PATCH /admin/referrals/{id}         | `{status, reason}`                           | referral                                                                            |
| PATCH /admin/reviews/{id}                | `{status, reason}`                           | review                                                                              |
| GET, POST, PATCH /admin/ads              | ad fields                                    | ads                                                                                 |
| GET, POST, PATCH /admin/platform-plans   | plan fields                                  | plans                                                                               |
| GET /admin/audit-logs                    | filters                                      | entries                                                                             |

### Webhooks (public, signature checked)

| Method and path         | Payload                | Response  |
| ----------------------- | ---------------------- | --------- |
| POST /webhooks/razorpay | provider event         | 200       |
| GET /webhooks/whatsapp  | verification challenge | challenge |
| POST /webhooks/whatsapp | messages and statuses  | 200       |

## 6. Security Design

- **OTP:** 6 digits, HMAC-SHA-256 hashed, 5-minute expiry, 5 attempts; 3 sends per phone per 15 minutes, plus IP limits.
- **Passwords:** Argon2id (19 MiB, 2 iterations, parallelism 1), minimum 10 characters when setting/updating a user password (`PATCH /users/me`); `POST /auth/password-sessions` accepts `min(1).max(128)` for hash verification. Non-production seed (`apps/api/src/cli/seed.ts`) idempotently pre-seeds demo Platform Admins `+916394843151` and `+917987491495` with password `demo@123` (skipped when `NODE_ENV=production`).
- **Tokens:** access JWT (EdDSA, 15 minutes); opaque refresh token (30 days), rotated on use. Reuse of an old token revokes the whole family.
- **Storage:** mobile app uses Expo SecureStore. Web (Admin & owner subscription checkout only) uses `HttpOnly`, `Secure`, `SameSite=Lax` cookies.
- **CSRF:** for web cookie requests, check `Origin` and a signed double-submit token in `X-CSRF-Token`. Bearer-token requests from the mobile app do not need it.
- **RBAC:** `AuthGuard` → `MembershipGuard` (loads the role for this business) → `@require_permission('billing:write')`. Permissions: `menu:write`, `kitchen:read`, `delivery:write`, `members:write`, `payments:record`, `billing:write`, `reports:read`. Owners have all; staff get only those granted and can never get `billing:write` or `reports:read`; members see only their own records. Database RLS is the second layer.
- **Suspended subscription:** a guard rejects owner writes with `SUBSCRIPTION_SUSPENDED`, except paying the subscription and exporting data. Member reads, tickets and receipts stay available.
- **WhatsApp:** verify the signature; identify by sender number; require a confirm button for payment or leave actions.
- **Uploads:** pre-signed URLs, private bucket, type and size limits (5 MB), malware scan before use.
- **Privacy:** ID documents encrypted with KMS; full Aadhaar numbers are never stored; images must be masked before upload. Under-18 users need guardian consent.
- **General:** TLS 1.2+, schema validation on all input, parameterised queries, strict CORS, secrets in AWS Secrets Manager.

## 7. Frontend Technical Design

**Mobile (all mess & PG operations):** Expo Router with route groups `(auth)`, `(owner)`, `(staff)`, `(member)` and `(seeker)`; a role switcher for people with several memberships. No owner subscription purchase buttons or checkout links inside the mobile app (per PDR 9.2).

- Server data: TanStack Query. Local UI state: Zustand _(default)_. Forms: React Hook Form with Zod schemas from `packages/shared`.
- Offline: cache kitchen counts, delivery list, menu and bills in SQLite with a "last updated" time. Only delivery ticks queue offline; skips and payments need a connection, so no one believes a late skip was accepted.
- i18n: i18next with `en` and `hi`.
- Push deep links open the related bill, ticket or menu.

**Web (strictly platform-only — NO mess or PG operational work):** Next.js App Router with React components:

- Server-rendered public read-only discovery listings (`/`, `/listings`, `/properties/[id]`) + legal pages (`/privacy`, `/terms`, `/delete-account`).
- Client dashboards **only** for Platform Admin (`/admin/*`) and Owner Subscription Plans & Checkout (`/pricing`, `/billing/checkout`). No menu, attendance, delivery, room/bed, member, ledger or ticket management screens exist on web.

**UX rules:** owner home shows headcount, dues and open tickets; large touch targets; every list has loading, empty and error states.

## 8. Third-Party Integration Design

### 8.1 Email / OTP

- OTP by SMS through MSG91 with DLT-registered templates. No automatic WhatsApp fallback _(default)_.
- Email is optional (owner receipts, admin alerts) through Amazon SES.
- Providers sit behind `OtpProvider` and `EmailProvider` interfaces; local and test use fakes.

### 8.2 Payment Gateway (Sandbox)

- Razorpay test mode: Orders and Payment Links, Route for linked owner accounts, Subscriptions for platform plans. Route eligibility and fees must be confirmed with Razorpay.
- Verify the webhook HMAC on the raw body, store in `webhook_events`, reply 200, process in the worker.
- A daily reconciliation job compares provider records with `payments`.

### 8.3 Messaging, maps, OCR

- **WhatsApp:** approved utility templates; check the plan quota before sending; fall back to push.
- **Push:** FCM (delivers to iOS through APNs); delete invalid tokens.
- **Maps:** used for address picking; distance search runs in PostGIS.
- **OCR:** Google Vision text detection; results always pass human review and owner approval.

## 9. Infrastructure & DevOps

**Local:** `docker compose` runs postgres (PostGIS image), valkey, api, worker and web, with fake providers. Mobile runs on the host with Expo.

**AWS (ap-south-1):** ALB, ECS Fargate (2+ API tasks, 1+ worker), RDS PostgreSQL Multi-AZ with point-in-time recovery, ElastiCache for Valkey, S3, CloudFront, WAF. Encrypted backups copy to ap-south-2. Targets _(default)_: restore point ≤ 15 minutes within region, ≤ 24 hours for regional loss; recovery time ≤ 4 hours.

**CI/CD (GitHub Actions)**

1. Pull request: lint, type check, unit and integration tests, dependency and secret scan.
2. Merge: build image, deploy to staging, run migrations, smoke test.
3. Tag: manual approval, production rolling deploy.
4. Mobile: EAS Build to TestFlight and Play testing tracks; EAS Update only for JavaScript fixes allowed by store rules.

Migrations are backward compatible (add, backfill, then remove), because older app versions stay in use.

## 10. Testing Strategy

Tests run in Docker with no external network; providers are faked.

- **Unit (Jest):** billing, pro-rata, utility split, cutoffs, subscription states. Property test: shares and ledger totals always balance.
- **Integration (Jest + Supertest, real Postgres and Valkey):** endpoints, permissions, tenant isolation, webhook replay, concurrent payments.
- **E2E:** Playwright for platform web flows (Admin, public discovery, subscription checkout) and Hurl/Supertest for API journeys. Mobile mess/PG flows use Maestro on an emulator; this runs outside the core Docker suite (iOS needs macOS).
- **Load (k6):** meal cutoff peak and month-start bill run.
- **Gates:** 90% line coverage on billing; 75% overall _(default)_.

## 11. Business Logic Algorithms

| Job                      | When (IST)  | Logic                                                                                   |
| ------------------------ | ----------- | --------------------------------------------------------------------------------------- |
| `outbox_publisher`       | Continuous  | Publish unsent events; consumers are idempotent                                         |
| `billing_draft_job`      | 1st, 01:00  | Draft previous month, in batches                                                        |
| `payment_reminder_job`   | Daily 10:00 | Due −3, 0, +3, +7; then mark for owner call                                             |
| `subscription_state_job` | Daily 00:30 | Trial end; overdue; warn at due +15; suspend at due +22; payment restores at once       |
| `meal_cutoff_job`        | Every 5 min | Freeze counts; notify owner and staff                                                   |
| `ticket_autoclose_job`   | Daily 02:00 | Close resolved tickets after 7 quiet days                                               |
| `referral_qualify_job`   | Daily 03:00 | After 2 paid months and fraud checks, create rewards; cashback = min(30% of fees, ₹300) |
| `reconciliation_job`     | Daily 04:00 | Flag mismatches for admin                                                               |
| `retention_purge_job`    | Daily 05:00 | Delete expired OTPs, sessions and documents; anonymise deleted users                    |

**Retention** _(default, confirm with a lawyer and CA)_: OTPs 1 day; ID documents 180 days after leaving; financial records 8 years; logs at least 1 year; import photos 30 days after import.

**Review eligibility:** a current or past membership of at least 14 days at the property.

## 12. Error Handling & Logging

Error shape:

```json
{
  "error": {
    "code": "CUTOFF_PASSED",
    "message": "The time to skip lunch has passed.",
    "details": [],
    "request_id": "..."
  }
}
```

| Status          | Use                                                                      |
| --------------- | ------------------------------------------------------------------------ |
| 400 / 422       | Bad format / rule broken                                                 |
| 401 / 403 / 404 | Not signed in / not allowed / not found (also for another tenant's data) |
| 409             | Duplicate or conflicting state                                           |
| 429 / 500       | Rate limit / unexpected fault                                            |

- Messages are plain, translated by `code`, and say what to do next. No stack traces reach users.
- JSON logs: `timestamp, level, request_id, user_id, business_id, route, status, duration_ms, message`.
- Levels: ERROR (needs action), WARN (retry or suspicious), INFO (business events), DEBUG (local only).
- Never log OTPs, tokens, ID data or full phone numbers.
- Alerts: error rate, p95 over 400 ms, queue backlog, webhook failures, reconciliation mismatch.
- Queue retries: 5 with exponential backoff, then a dead-letter queue.

## 13. Operational Runbook

These scripts are to be defined in `package.json` during M1.

```bash
corepack enable && pnpm install
cp .env.example .env
docker compose up -d postgres valkey
pnpm db:migrate
pnpm --filter @messmate/api db:seed   # non-production only: seeds demo Platform Admins (+916394843151, +917987491495 / demo@123)
docker compose up -d api worker web
pnpm --filter mobile start

docker compose -f docker-compose.test.yml run --rm tests
pnpm lint && pnpm typecheck

docker compose logs -f api worker
docker compose down
```

**Rollback:** redeploy the previous image; fix data with a new migration, not by editing the ledger.

## 14. Technical Dependencies & Licenses

The stack is JavaScript, so there are no Python packages. Verify licences with an automated scan at each release.

| Dependency                                                                                           | Licence            |
| ---------------------------------------------------------------------------------------------------- | ------------------ |
| Node.js, React, React Native, Expo, Next.js, NestJS                                                  | MIT                |
| TypeScript, Prisma, Playwright, Maestro                                                              | Apache-2.0         |
| PostgreSQL                                                                                           | PostgreSQL License |
| PostGIS                                                                                              | GPL-2.0-or-later   |
| Valkey                                                                                               | BSD-3-Clause       |
| BullMQ, Zod, TanStack Query, Zustand, React Hook Form, i18next, Jest, Supertest, jose, argon2 (node) | MIT                |
| k6 (test tool only)                                                                                  | AGPL-3.0           |

Prisma handles models and migrations; PostGIS columns, RLS and exclusion constraints use raw SQL migrations.

## 15. Open Issues & Decisions Pending

1. Is Razorpay Route available to small, unregistered mess owners? If not, launch with `direct_upi` and cash.
2. Will Apple accept web-only owner subscription checkout? Keep Apple In-App Purchase fallback endpoints ready if required by review.
3. Member UPI Autopay is deferred until the gateway setup is confirmed.
4. One shared WhatsApp number or one per large owner?
5. Are the skip-credit and 15 + 7 day rules as the founder intends?
6. Legal review: retention, guardian consent, spin rewards, tenant verification by state.

## 16. Appendix — Environment Variable Reference

```dotenv
NODE_ENV=development
APP_URL=http://localhost:3000
API_URL=http://localhost:4000
API_PORT=4000
CORS_ORIGINS=http://localhost:3000

DATABASE_URL=postgresql://messmate:change_me@localhost:5432/messmate
VALKEY_URL=redis://localhost:6379

JWT_PRIVATE_KEY=
JWT_PUBLIC_KEY=
CSRF_SECRET=
OTP_HMAC_SECRET=

AWS_REGION=ap-south-1
S3_BUCKET=messmate-local
KMS_KEY_ID=

OTP_PROVIDER=fake
MSG91_AUTH_KEY=
MSG91_TEMPLATE_ID=
EMAIL_PROVIDER=fake
SES_FROM_ADDRESS=

RAZORPAY_KEY_ID=
RAZORPAY_KEY_SECRET=
RAZORPAY_WEBHOOK_SECRET=

WHATSAPP_PHONE_NUMBER_ID=
WHATSAPP_ACCESS_TOKEN=
WHATSAPP_APP_SECRET=
WHATSAPP_VERIFY_TOKEN=

FCM_SERVICE_ACCOUNT_JSON=
GOOGLE_VISION_CREDENTIALS_JSON=
GOOGLE_MAPS_API_KEY=
SENTRY_DSN=

EXPO_PUBLIC_API_URL=http://localhost:4000/api/v1
```
