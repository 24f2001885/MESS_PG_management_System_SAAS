-- P1: Identity, businesses, properties, memberships, imports & audit logs (TDR 1.3 Sections 4 & 6)

CREATE TABLE users (
  id                UUID PRIMARY KEY,
  phone             VARCHAR(15) NOT NULL UNIQUE,
  full_name         VARCHAR(100) NOT NULL,
  email             CITEXT UNIQUE,
  password_hash     TEXT,
  language          VARCHAR(5) NOT NULL DEFAULT 'en' CHECK (language IN ('en', 'hi')),
  date_of_birth     DATE,
  is_platform_admin BOOLEAN NOT NULL DEFAULT false,
  deleted_at        TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE otp_requests (
  id          UUID PRIMARY KEY,
  phone       VARCHAR(15) NOT NULL,
  code_hash   TEXT NOT NULL,
  expires_at  TIMESTAMPTZ NOT NULL,
  attempts    SMALLINT NOT NULL DEFAULT 0,
  consumed_at TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_otp_requests_phone ON otp_requests (phone);

CREATE TABLE sessions (
  id                 UUID PRIMARY KEY,
  user_id            UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  refresh_token_hash TEXT NOT NULL UNIQUE,
  family_id          UUID NOT NULL,
  device_name        VARCHAR(100),
  expires_at         TIMESTAMPTZ NOT NULL,
  revoked_at         TIMESTAMPTZ,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_sessions_user_id ON sessions (user_id);
CREATE INDEX idx_sessions_family_id ON sessions (family_id);

CREATE TABLE device_tokens (
  id         UUID PRIMARY KEY,
  user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token      TEXT NOT NULL UNIQUE,
  platform   TEXT NOT NULL CHECK (platform IN ('android', 'ios')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE consents (
  id             UUID PRIMARY KEY,
  user_id        UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose        TEXT NOT NULL CHECK (purpose IN ('terms', 'whatsapp', 'location', 'guardian')),
  notice_version VARCHAR(20) NOT NULL,
  guardian_phone VARCHAR(15),
  granted_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  withdrawn_at   TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_consents_user_purpose ON consents (user_id, purpose);

CREATE TABLE businesses (
  id                  UUID PRIMARY KEY,
  owner_id            UUID NOT NULL REFERENCES users(id),
  name                VARCHAR(120) NOT NULL,
  kind                TEXT NOT NULL CHECK (kind IN ('mess', 'pg', 'both')),
  upi_id              VARCHAR(100),
  gateway_account_id  VARCHAR(100),
  verification_status TEXT NOT NULL DEFAULT 'pending'
                        CHECK (verification_status IN ('pending', 'verified', 'rejected')),
  suspended_at        TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE properties (
  id          UUID PRIMARY KEY,
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  name        VARCHAR(120) NOT NULL,
  address     TEXT NOT NULL,
  city        VARCHAR(80) NOT NULL,
  state       VARCHAR(80) NOT NULL,
  pincode     CHAR(6) NOT NULL,
  location    GEOGRAPHY(Point, 4326) NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_properties_business_id ON properties (business_id);
CREATE INDEX idx_properties_city ON properties (city);
CREATE INDEX idx_properties_location ON properties USING GIST (location);

CREATE TABLE memberships (
  id               UUID PRIMARY KEY,
  business_id      UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  property_id      UUID REFERENCES properties(id) ON DELETE CASCADE,
  user_id          UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role             TEXT NOT NULL CHECK (role IN ('owner', 'staff', 'member')),
  permissions      TEXT[] NOT NULL DEFAULT '{}',
  status           TEXT NOT NULL CHECK (status IN ('invited', 'pending', 'active', 'on_notice', 'left')),
  joined_on        DATE,
  left_on          DATE,
  delivery_address TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_memberships_property_required CHECK (role = 'owner' OR property_id IS NOT NULL)
);
CREATE UNIQUE INDEX uq_memberships_property_user_role
  ON memberships (property_id, user_id, role)
  WHERE property_id IS NOT NULL;
CREATE UNIQUE INDEX uq_memberships_business_owner_null_prop
  ON memberships (business_id, user_id, role)
  WHERE property_id IS NULL;
CREATE INDEX idx_memberships_business_status ON memberships (business_id, status);
CREATE INDEX idx_memberships_user_id ON memberships (user_id);

CREATE TABLE import_jobs (
  id          UUID PRIMARY KEY,
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  source      TEXT NOT NULL CHECK (source IN ('csv', 'photo', 'assisted')),
  s3_key      TEXT,
  status      TEXT NOT NULL CHECK (status IN ('queued', 'extracted', 'in_review', 'awaiting_owner', 'imported', 'failed')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_import_jobs_business_id ON import_jobs (business_id);

CREATE TABLE import_rows (
  id            UUID PRIMARY KEY,
  import_job_id UUID NOT NULL REFERENCES import_jobs(id) ON DELETE CASCADE,
  business_id   UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  raw_data      JSONB NOT NULL,
  parsed_data   JSONB,
  status        TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'rejected', 'imported')),
  error         TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_import_rows_job_id ON import_rows (import_job_id);
CREATE INDEX idx_import_rows_business_id ON import_rows (business_id);

CREATE TABLE audit_logs (
  id          UUID PRIMARY KEY,
  actor_id    UUID REFERENCES users(id),
  business_id UUID REFERENCES businesses(id) ON DELETE SET NULL,
  action      VARCHAR(80) NOT NULL,
  entity_type VARCHAR(50) NOT NULL,
  entity_id   UUID NOT NULL,
  changes     JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_audit_logs_business_id ON audit_logs (business_id);
CREATE INDEX idx_audit_logs_created_at ON audit_logs (created_at DESC);

-- Non-superuser application role for PostgreSQL RLS enforcement
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'messmate_app') THEN
    CREATE ROLE messmate_app NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE;
  END IF;
END $$;

GRANT USAGE ON SCHEMA public TO messmate_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO messmate_app;

-- Enable and force RLS on tenant-owned tables
ALTER TABLE businesses  ENABLE ROW LEVEL SECURITY;
ALTER TABLE businesses  FORCE  ROW LEVEL SECURITY;
ALTER TABLE properties  ENABLE ROW LEVEL SECURITY;
ALTER TABLE properties  FORCE  ROW LEVEL SECURITY;
ALTER TABLE memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE memberships FORCE  ROW LEVEL SECURITY;
ALTER TABLE import_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE import_jobs FORCE  ROW LEVEL SECURITY;
ALTER TABLE import_rows ENABLE ROW LEVEL SECURITY;
ALTER TABLE import_rows FORCE  ROW LEVEL SECURITY;
ALTER TABLE audit_logs  ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs  FORCE  ROW LEVEL SECURITY;

CREATE POLICY rls_businesses_isolation ON businesses
  USING (
    current_setting('app.is_admin', true) = 'true'
    OR id = NULLIF(current_setting('app.business_id', true), '')::uuid
    OR owner_id = NULLIF(current_setting('app.user_id', true), '')::uuid
  )
  WITH CHECK (
    current_setting('app.is_admin', true) = 'true'
    OR id = NULLIF(current_setting('app.business_id', true), '')::uuid
    OR owner_id = NULLIF(current_setting('app.user_id', true), '')::uuid
  );

CREATE POLICY rls_properties_isolation ON properties
  USING (
    current_setting('app.is_admin', true) = 'true'
    OR business_id = NULLIF(current_setting('app.business_id', true), '')::uuid
  )
  WITH CHECK (
    current_setting('app.is_admin', true) = 'true'
    OR business_id = NULLIF(current_setting('app.business_id', true), '')::uuid
  );

CREATE POLICY rls_memberships_isolation ON memberships
  USING (
    current_setting('app.is_admin', true) = 'true'
    OR business_id = NULLIF(current_setting('app.business_id', true), '')::uuid
    OR user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
  )
  WITH CHECK (
    current_setting('app.is_admin', true) = 'true'
    OR business_id = NULLIF(current_setting('app.business_id', true), '')::uuid
    OR user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
  );

CREATE POLICY rls_import_jobs_isolation ON import_jobs
  USING (
    current_setting('app.is_admin', true) = 'true'
    OR business_id = NULLIF(current_setting('app.business_id', true), '')::uuid
  )
  WITH CHECK (
    current_setting('app.is_admin', true) = 'true'
    OR business_id = NULLIF(current_setting('app.business_id', true), '')::uuid
  );

CREATE POLICY rls_import_rows_isolation ON import_rows
  USING (
    current_setting('app.is_admin', true) = 'true'
    OR business_id = NULLIF(current_setting('app.business_id', true), '')::uuid
  )
  WITH CHECK (
    current_setting('app.is_admin', true) = 'true'
    OR business_id = NULLIF(current_setting('app.business_id', true), '')::uuid
  );

CREATE POLICY rls_audit_logs_isolation ON audit_logs
  USING (
    current_setting('app.is_admin', true) = 'true'
    OR business_id = NULLIF(current_setting('app.business_id', true), '')::uuid
  )
  WITH CHECK (
    current_setting('app.is_admin', true) = 'true'
    OR actor_id = NULLIF(current_setting('app.user_id', true), '')::uuid
    OR business_id = NULLIF(current_setting('app.business_id', true), '')::uuid
  );
