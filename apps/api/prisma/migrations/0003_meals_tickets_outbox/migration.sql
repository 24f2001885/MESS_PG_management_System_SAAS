-- P2: Mess operations, kitchen, delivery, tickets, notices, notifications & outbox (TDR 1.3 Sections 4 & 6)

CREATE TABLE meal_plans (
  id                  UUID PRIMARY KEY,
  business_id         UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  name                VARCHAR(100) NOT NULL,
  meal_types          TEXT[] NOT NULL,
  monthly_price_paise INTEGER NOT NULL CHECK (monthly_price_paise >= 0),
  skip_credit_paise   INTEGER NOT NULL CHECK (skip_credit_paise >= 0),
  min_skip_days       SMALLINT NOT NULL DEFAULT 1 CHECK (min_skip_days >= 1),
  extra_price_paise   INTEGER NOT NULL DEFAULT 0 CHECK (extra_price_paise >= 0),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_meal_plans_business_id ON meal_plans (business_id);

CREATE TABLE plan_subscriptions (
  id                  UUID PRIMARY KEY,
  business_id         UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  membership_id       UUID NOT NULL REFERENCES memberships(id) ON DELETE CASCADE,
  meal_plan_id        UUID NOT NULL REFERENCES meal_plans(id) ON DELETE RESTRICT,
  starts_on           DATE NOT NULL,
  ends_on             DATE,
  meal_types          TEXT[] NOT NULL,
  monthly_price_paise INTEGER NOT NULL CHECK (monthly_price_paise >= 0),
  skip_credit_paise   INTEGER NOT NULL CHECK (skip_credit_paise >= 0),
  min_skip_days       SMALLINT NOT NULL DEFAULT 1,
  extra_price_paise   INTEGER NOT NULL DEFAULT 0 CHECK (extra_price_paise >= 0),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_plan_subscriptions_business_membership ON plan_subscriptions (business_id, membership_id);

CREATE TABLE meal_cutoffs (
  id          UUID PRIMARY KEY,
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  property_id UUID NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  meal_type   TEXT NOT NULL CHECK (meal_type IN ('breakfast', 'lunch', 'dinner')),
  cutoff_time VARCHAR(5) NOT NULL,
  day_offset  SMALLINT NOT NULL DEFAULT 0 CHECK (day_offset BETWEEN -2 AND 0),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (property_id, meal_type)
);
CREATE INDEX idx_meal_cutoffs_business_id ON meal_cutoffs (business_id);

CREATE TABLE menus (
  id          UUID PRIMARY KEY,
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  property_id UUID NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  menu_date   DATE NOT NULL,
  meal_type   TEXT NOT NULL CHECK (meal_type IN ('breakfast', 'lunch', 'dinner')),
  items       TEXT[] NOT NULL DEFAULT '{}'::TEXT[],
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (property_id, menu_date, meal_type)
);
CREATE INDEX idx_menus_business_date ON menus (business_id, menu_date);

CREATE TABLE meal_skips (
  id            UUID PRIMARY KEY,
  business_id   UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  property_id   UUID NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  membership_id UUID NOT NULL REFERENCES memberships(id) ON DELETE CASCADE,
  meal_date     DATE NOT NULL,
  meal_type     TEXT NOT NULL CHECK (meal_type IN ('breakfast', 'lunch', 'dinner')),
  cancelled_at  TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (membership_id, meal_date, meal_type)
);
CREATE INDEX idx_meal_skips_business_date ON meal_skips (business_id, meal_date, meal_type);

CREATE TABLE meal_closures (
  id          UUID PRIMARY KEY,
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  property_id UUID NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  closed_on   DATE NOT NULL,
  meal_type   TEXT NOT NULL CHECK (meal_type IN ('breakfast', 'lunch', 'dinner')),
  reason      VARCHAR(240),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (property_id, closed_on, meal_type)
);
CREATE INDEX idx_meal_closures_business_id ON meal_closures (business_id);

CREATE TABLE extra_orders (
  id            UUID PRIMARY KEY,
  business_id   UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  property_id   UUID NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  membership_id UUID NOT NULL REFERENCES memberships(id) ON DELETE CASCADE,
  meal_date     DATE NOT NULL,
  meal_type     TEXT NOT NULL CHECK (meal_type IN ('breakfast', 'lunch', 'dinner')),
  quantity      SMALLINT NOT NULL CHECK (quantity >= 1),
  unit_paise    INTEGER NOT NULL CHECK (unit_paise >= 0),
  cancelled_at  TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_extra_orders_business_date ON extra_orders (business_id, meal_date, meal_type);

CREATE TABLE deliveries (
  id               UUID PRIMARY KEY,
  business_id      UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  property_id      UUID NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  membership_id    UUID NOT NULL REFERENCES memberships(id) ON DELETE CASCADE,
  meal_date        DATE NOT NULL,
  meal_type        TEXT NOT NULL CHECK (meal_type IN ('breakfast', 'lunch', 'dinner')),
  delivery_address TEXT NOT NULL,
  delivered        BOOLEAN NOT NULL DEFAULT false,
  delivered_at     TIMESTAMPTZ,
  delivered_by     UUID REFERENCES users(id),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (membership_id, meal_date, meal_type)
);
CREATE INDEX idx_deliveries_business_date ON deliveries (business_id, meal_date, meal_type);

CREATE TABLE tickets (
  id              UUID PRIMARY KEY,
  business_id     UUID REFERENCES businesses(id) ON DELETE CASCADE,
  created_by      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category        TEXT NOT NULL CHECK (category IN ('food', 'hygiene', 'room', 'utility', 'billing', 'safety', 'other')),
  subject         VARCHAR(150) NOT NULL,
  status          TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'acknowledged', 'resolved', 'closed')),
  is_urgent       BOOLEAN NOT NULL DEFAULT false,
  last_activity_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_tickets_business_status ON tickets (business_id, status);
CREATE INDEX idx_tickets_created_by ON tickets (created_by);

CREATE TABLE ticket_messages (
  id         UUID PRIMARY KEY,
  ticket_id  UUID NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  business_id UUID REFERENCES businesses(id) ON DELETE CASCADE,
  sender_id  UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body       TEXT NOT NULL,
  s3_key     TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_ticket_messages_ticket_id ON ticket_messages (ticket_id, created_at);

CREATE TABLE notices (
  id          UUID PRIMARY KEY,
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  property_id UUID NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  author_id   UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title       VARCHAR(150) NOT NULL,
  body        TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_notices_property_created ON notices (property_id, created_at DESC);

CREATE TABLE notifications (
  id          UUID PRIMARY KEY,
  business_id UUID REFERENCES businesses(id) ON DELETE CASCADE,
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  dedupe_key  VARCHAR(200) NOT NULL UNIQUE,
  title       VARCHAR(150) NOT NULL,
  body        TEXT NOT NULL,
  data        JSONB NOT NULL DEFAULT '{}'::jsonb,
  sent_at     TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_notifications_user_id ON notifications (user_id, created_at DESC);

CREATE TABLE outbox_events (
  id          UUID PRIMARY KEY,
  business_id UUID REFERENCES businesses(id) ON DELETE CASCADE,
  event_type  VARCHAR(80) NOT NULL,
  payload     JSONB NOT NULL,
  status      TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'sent', 'failed')),
  attempts    SMALLINT NOT NULL DEFAULT 0,
  next_run_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_error  TEXT,
  sent_at     TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_outbox_pending ON outbox_events (status, next_run_at);

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO messmate_app;

-- Enable and force RLS on all P2 tenant tables
ALTER TABLE meal_plans         ENABLE ROW LEVEL SECURITY;
ALTER TABLE meal_plans         FORCE  ROW LEVEL SECURITY;
ALTER TABLE plan_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE plan_subscriptions FORCE  ROW LEVEL SECURITY;
ALTER TABLE meal_cutoffs       ENABLE ROW LEVEL SECURITY;
ALTER TABLE meal_cutoffs       FORCE  ROW LEVEL SECURITY;
ALTER TABLE menus              ENABLE ROW LEVEL SECURITY;
ALTER TABLE menus              FORCE  ROW LEVEL SECURITY;
ALTER TABLE meal_skips         ENABLE ROW LEVEL SECURITY;
ALTER TABLE meal_skips         FORCE  ROW LEVEL SECURITY;
ALTER TABLE meal_closures      ENABLE ROW LEVEL SECURITY;
ALTER TABLE meal_closures      FORCE  ROW LEVEL SECURITY;
ALTER TABLE extra_orders       ENABLE ROW LEVEL SECURITY;
ALTER TABLE extra_orders       FORCE  ROW LEVEL SECURITY;
ALTER TABLE deliveries         ENABLE ROW LEVEL SECURITY;
ALTER TABLE deliveries         FORCE  ROW LEVEL SECURITY;
ALTER TABLE tickets            ENABLE ROW LEVEL SECURITY;
ALTER TABLE tickets            FORCE  ROW LEVEL SECURITY;
ALTER TABLE ticket_messages    ENABLE ROW LEVEL SECURITY;
ALTER TABLE ticket_messages    FORCE  ROW LEVEL SECURITY;
ALTER TABLE notices            ENABLE ROW LEVEL SECURITY;
ALTER TABLE notices            FORCE  ROW LEVEL SECURITY;
ALTER TABLE notifications      ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications      FORCE  ROW LEVEL SECURITY;
ALTER TABLE outbox_events      ENABLE ROW LEVEL SECURITY;
ALTER TABLE outbox_events      FORCE  ROW LEVEL SECURITY;

CREATE POLICY rls_meal_plans_isolation ON meal_plans
  USING (current_setting('app.is_admin', true) = 'true' OR business_id = NULLIF(current_setting('app.business_id', true), '')::uuid)
  WITH CHECK (current_setting('app.is_admin', true) = 'true' OR business_id = NULLIF(current_setting('app.business_id', true), '')::uuid);

CREATE POLICY rls_plan_subscriptions_isolation ON plan_subscriptions
  USING (current_setting('app.is_admin', true) = 'true' OR business_id = NULLIF(current_setting('app.business_id', true), '')::uuid)
  WITH CHECK (current_setting('app.is_admin', true) = 'true' OR business_id = NULLIF(current_setting('app.business_id', true), '')::uuid);

CREATE POLICY rls_meal_cutoffs_isolation ON meal_cutoffs
  USING (current_setting('app.is_admin', true) = 'true' OR business_id = NULLIF(current_setting('app.business_id', true), '')::uuid)
  WITH CHECK (current_setting('app.is_admin', true) = 'true' OR business_id = NULLIF(current_setting('app.business_id', true), '')::uuid);

CREATE POLICY rls_menus_isolation ON menus
  USING (current_setting('app.is_admin', true) = 'true' OR business_id = NULLIF(current_setting('app.business_id', true), '')::uuid)
  WITH CHECK (current_setting('app.is_admin', true) = 'true' OR business_id = NULLIF(current_setting('app.business_id', true), '')::uuid);

CREATE POLICY rls_meal_skips_isolation ON meal_skips
  USING (current_setting('app.is_admin', true) = 'true' OR business_id = NULLIF(current_setting('app.business_id', true), '')::uuid)
  WITH CHECK (current_setting('app.is_admin', true) = 'true' OR business_id = NULLIF(current_setting('app.business_id', true), '')::uuid);

CREATE POLICY rls_meal_closures_isolation ON meal_closures
  USING (current_setting('app.is_admin', true) = 'true' OR business_id = NULLIF(current_setting('app.business_id', true), '')::uuid)
  WITH CHECK (current_setting('app.is_admin', true) = 'true' OR business_id = NULLIF(current_setting('app.business_id', true), '')::uuid);

CREATE POLICY rls_extra_orders_isolation ON extra_orders
  USING (current_setting('app.is_admin', true) = 'true' OR business_id = NULLIF(current_setting('app.business_id', true), '')::uuid)
  WITH CHECK (current_setting('app.is_admin', true) = 'true' OR business_id = NULLIF(current_setting('app.business_id', true), '')::uuid);

CREATE POLICY rls_deliveries_isolation ON deliveries
  USING (current_setting('app.is_admin', true) = 'true' OR business_id = NULLIF(current_setting('app.business_id', true), '')::uuid)
  WITH CHECK (current_setting('app.is_admin', true) = 'true' OR business_id = NULLIF(current_setting('app.business_id', true), '')::uuid);

CREATE POLICY rls_tickets_isolation ON tickets
  USING (
    current_setting('app.is_admin', true) = 'true'
    OR created_by = NULLIF(current_setting('app.user_id', true), '')::uuid
    OR (business_id IS NOT NULL AND business_id = NULLIF(current_setting('app.business_id', true), '')::uuid)
  )
  WITH CHECK (
    current_setting('app.is_admin', true) = 'true'
    OR created_by = NULLIF(current_setting('app.user_id', true), '')::uuid
    OR (business_id IS NOT NULL AND business_id = NULLIF(current_setting('app.business_id', true), '')::uuid)
  );

CREATE POLICY rls_ticket_messages_isolation ON ticket_messages
  USING (
    current_setting('app.is_admin', true) = 'true'
    OR sender_id = NULLIF(current_setting('app.user_id', true), '')::uuid
    OR (business_id IS NOT NULL AND business_id = NULLIF(current_setting('app.business_id', true), '')::uuid)
  )
  WITH CHECK (
    current_setting('app.is_admin', true) = 'true'
    OR sender_id = NULLIF(current_setting('app.user_id', true), '')::uuid
    OR (business_id IS NOT NULL AND business_id = NULLIF(current_setting('app.business_id', true), '')::uuid)
  );

CREATE POLICY rls_notices_isolation ON notices
  USING (current_setting('app.is_admin', true) = 'true' OR business_id = NULLIF(current_setting('app.business_id', true), '')::uuid)
  WITH CHECK (current_setting('app.is_admin', true) = 'true' OR business_id = NULLIF(current_setting('app.business_id', true), '')::uuid);

CREATE POLICY rls_notifications_isolation ON notifications
  USING (
    current_setting('app.is_admin', true) = 'true'
    OR user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
    OR (business_id IS NOT NULL AND business_id = NULLIF(current_setting('app.business_id', true), '')::uuid)
  )
  WITH CHECK (
    current_setting('app.is_admin', true) = 'true'
    OR user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
    OR (business_id IS NOT NULL AND business_id = NULLIF(current_setting('app.business_id', true), '')::uuid)
  );

CREATE POLICY rls_outbox_events_isolation ON outbox_events
  USING (
    current_setting('app.is_admin', true) = 'true'
    OR (business_id IS NOT NULL AND business_id = NULLIF(current_setting('app.business_id', true), '')::uuid)
  )
  WITH CHECK (
    current_setting('app.is_admin', true) = 'true'
    OR (business_id IS NOT NULL AND business_id = NULLIF(current_setting('app.business_id', true), '')::uuid)
  );
