#!/usr/bin/env bash
# P1.sh - MessMate Phase 1: Identity, businesses & members (continuous SWE workflow)
# Aligned with PDR 1.3, TDR 1.3, UI/UX Plan 1.2 & Master Blueprint 1.2
# (Mobile app for all mess/PG ops; minimal Next.js web ONLY for Platform Admin,
#  public read-only Discovery, Owner Subscription Checkout & Legal pages.)
#
# Usage:
#   bash scripts/P1.sh                               # Interactive menu
#   bash scripts/P1.sh init                          # One-time instructions to add P1.sh to main
#   bash scripts/P1.sh abhishek                      # Seed/switch backend API, Prisma, RLS & tests
#   bash scripts/P1.sh harshlata                     # Seed/switch mobile, platform web admin & tests
#   bash scripts/P1.sh test [--skip-docker]          # Run phase quality, security & Docker gates
#   bash scripts/P1.sh submit ["type(scope): msg"]   # Gate, commit & push current branch to GitHub
#   bash scripts/P1.sh integrate [--push]            # Pull from GitHub, merge into p1, test & PR
#   bash scripts/P1.sh status                        # Branch sync, SEED_PENDING & dev tools check
set -euo pipefail

PHASE="P1"
PHASE_TAG="v0.2.0-p1"
BRANCH_MAIN="main"
BRANCH_ABHISHEK="p1_abhishek"
BRANCH_HARSHLATA="p1_harshlata"
BRANCH_INTEGRATION="p1"
FILES=()
TEST_PASS=0
TEST_FAIL=0
TEST_SKIP=0

# ---------------------------------------------------------------- helpers
die()  { echo "ERROR: $*" >&2; exit 1; }
info() { echo "[INFO] $*"; }
warn() { echo "[WARN] $*" >&2; }
ok()   { echo "[PASS] $*"; }
step() { printf '\n==> %s\n' "$*"; }

has_cmd() { command -v "$1" >/dev/null 2>&1; }
has_ref() { git rev-parse --verify -q "$1" >/dev/null 2>&1; }

# Writes stdin to a file. Never overwrites existing work.
seed() {
  local path="$1"
  mkdir -p "$(dirname "$path")"
  if [[ -e "$path" ]]; then
    cat >/dev/null
    echo "  kept    $path"
  else
    cat >"$path"
    echo "  created $path"
  fi
  FILES+=("$path")
}

# ts <path> <purpose> <prompt> <debug> <tests>
ts_seed() {
  seed "$1" <<EOF
/*
SEED_PENDING
FILE PURPOSE: $2
PROMPT FOR LLM IMPLEMENTATION:
$3
DEBUGGING:
// $4
OFFLINE DOCKER TEST CASES:
$5
*/
EOF
}

require_repo() {
  git rev-parse --is-inside-work-tree >/dev/null 2>&1 || die "Run this inside your git repository."
  cd "$(git rev-parse --show-toplevel)"
}

require_origin() {
  git remote get-url origin >/dev/null 2>&1 || die "No 'origin' remote. Run: git remote add origin <url>"
}

require_clean_tree() {
  if [[ -n "$(git status --porcelain)" ]]; then
    die "You have uncommitted changes. Commit, stash, or choose Submit first (new script? run: bash scripts/P1.sh init)."
  fi
}

fetch_origin() {
  require_origin
  info "Fetching latest refs from origin..."
  git fetch --prune origin
}

ensure_origin_main() {
  has_ref "refs/remotes/origin/$BRANCH_MAIN" || die "origin/$BRANCH_MAIN not found. Push '$BRANCH_MAIN' first."
}

ensure_p0_merged() {
  local f
  for f in \
    apps/api/src/main.ts \
    apps/api/prisma/migrations/0001_enable_extensions/migration.sql \
    packages/shared/package.json \
    apps/mobile/package.json \
    apps/web/package.json; do
    git cat-file -e "origin/$BRANCH_MAIN:$f" 2>/dev/null \
      || die "P0 is not merged into origin/$BRANCH_MAIN yet (missing $f)."
  done
  if git grep -q "SEED_PENDING" "origin/$BRANCH_MAIN" -- . ':!scripts' ':!plandoc'; then
    die "origin/$BRANCH_MAIN still has unfinished P0 files (SEED_PENDING)."
  fi
}

switch_to_branch() {
  local branch="$1"
  if has_ref "refs/heads/$branch"; then
    git switch "$branch"
    if has_ref "refs/remotes/origin/$branch"; then
      info "Syncing '$branch' with origin/$branch..."
      git merge --ff-only "origin/$branch" || warn "Local '$branch' diverged from origin/$branch; pull/rebase before pushing."
    fi
  elif has_ref "refs/remotes/origin/$branch"; then
    git switch -c "$branch" --track "origin/$branch"
  else
    git switch --no-track -c "$branch" "origin/$BRANCH_MAIN"
  fi
}

origin_https_url() {
  local raw
  raw="$(git remote get-url origin 2>/dev/null || true)"
  raw="${raw%.git}"
  if [[ "$raw" =~ ^git@github\.com:(.+)$ ]]; then
    echo "https://github.com/${BASH_REMATCH[1]}"
  else
    echo "$raw"
  fi
}

list_seeded_files() {
  if [[ "${#FILES[@]}" -eq 0 ]]; then return; fi
  echo
  echo "FILES IN YOUR SLICE:"
  printf '  - %s\n' "${FILES[@]}"
}

# ---------------------------------------------------------------- project contract
project_info() {
  cat <<'EOF'

====================== P1 CONTRACT (TDR 1.3 / PDR 1.3) ======================
Goal    : Owner signs up, adds a property, brings in members/staff (invite,
          join request, CSV import with deferred opening dues), and platform
          admin verifies businesses & handles phone changes.
Clients : Mobile app (Android + iOS) -> ALL mess/PG ops + auth/owner/members.
          Platform Web (Next.js)     -> Platform Admin (/admin/*), read-only
                                        Discovery, Owner Pricing & Legal ONLY.
Stack   : Node.js 24 LTS | TypeScript 5 (strict) | pnpm workspaces
          Backend : NestJS (/api/v1) + Prisma + PostgreSQL 17/PostGIS + Valkey 8
          Auth    : Argon2id + HMAC-SHA256 OTP + EdDSA JWT (15m) + refresh (30d)
          Web     : Next.js App Router (HttpOnly cookie + X-CSRF-Token)
          Mobile  : Expo Router + TanStack Query + Zustand + SecureStore + i18next

Envelope & rules:
  Base /api/v1 | success {"data":...,"meta":{...}}
  error {"error":{"code","message","details","request_id"}}
  snake_case JSON/vars/DB | PascalCase types/classes | kebab-case files/URLs
  Money: BIGINT paise (never float) | IDs: UUIDv7 | UTC TIMESTAMPTZ | IST DATE

Endpoints (B = /businesses/{business_id}):
  POST   /auth/otp-requests                    {phone} -> {expires_in}
  POST   /auth/sessions                        {phone,code,device_name} -> {access_token,refresh_token,user}
  POST   /auth/password-sessions               {phone,password} -> same
  POST   /auth/token-refreshes                 {refresh_token} -> new token pair
  DELETE /auth/sessions/current                -> 204
  GET, PATCH /users/me                         {full_name?,language?,password?} -> {user,memberships}
  DELETE /users/me                             {code} -> {deletion_due_on}
  POST, DELETE /users/me/consents              {purpose,notice_version,guardian_phone?}
  POST   /businesses                           {name,kind,referral_code?} -> business (+ active owner membership, property_id=null)
  GET, PATCH B                                 {name?,upi_id?} -> business (upi_id stored now; used in P3)
  GET, POST  B/properties                      {name,address,city,state,pincode,latitude,longitude}
  POST   B/invites                             {property_id,phone,full_name,role,permissions?} -> {membership_id,invite_url}
  POST   /invites/{membership_id}/acceptances  {} -> membership (active; caller must match invited user_id)
  POST   /join-requests                        {property_id} -> membership (pending)
  GET    B/memberships                         ?status&role
  PATCH  B/memberships/{id}                    {status?,permissions?,delivery_address?}
  POST   B/uploads                             {content_type,size,kind} -> {upload_url,s3_key}
  POST   B/import-jobs                         {source,s3_key?} -> import_job
  GET    B/import-jobs/{id}                    -> job, rows
  PATCH  B/import-jobs/{id}/rows/{row_id}      {parsed_data,status} -> row
  POST   B/import-jobs/{id}/approvals          {} -> {imported_count} (keeps opening_due_paise for P3)
  GET    /admin/businesses                     ?verification_status
  PATCH  /admin/businesses/{id}                {verification_status?,suspended?,reason}
  PATCH  /admin/users/{id}/phone               {phone,reason} -> user (revokes sessions, audited)
  GET    /admin/audit-logs                     filters -> entries

Roles      : owner, staff, member
Status     : invited, pending, active, on_notice, left
Permissions: menu:write, kitchen:read, delivery:write, members:write,
             payments:record, billing:write, reports:read
             (staff NEVER receive billing:write or reports:read)
CSV cols   : full_name,phone,joined_on,opening_due_rupees
             (saved as opening_due_paise in import_rows.parsed_data; posted in P3)
=============================================================================
EOF
}

# ---------------------------------------------------------------- one-time init
init_script() {
  step "One-time setup instructions ($PHASE)"
  cat <<EOF
After P0 is merged into '$BRANCH_MAIN', add this script ONCE, then tell your partner:
  git switch $BRANCH_MAIN && git pull --ff-only origin $BRANCH_MAIN
  git add scripts/P1.sh
  git update-index --chmod=+x scripts/P1.sh
  git commit -m "chore(scripts): add P1 workflow script"
  git push origin $BRANCH_MAIN

Then each person runs:
  Abhishek  -> bash scripts/P1.sh abhishek
  Harshlata -> bash scripts/P1.sh harshlata
EOF
}

# ---------------------------------------------------------------- Abhishek slice
seed_abhishek() {
  step "Seeding Abhishek's $PHASE slice (shared schemas, Prisma/RLS, API modules, CLI & tests)"
  local a=apps/api/src m=apps/api/src/modules

  ts_seed packages/shared/src/schemas/p1.ts \
    "Shared Zod validation schemas for P1 (reused by API, platform web and mobile)." \
"1. Export snake_case schemas: phone_schema (+91 E.164 / 10-digit Indian mobile), otp_code_schema (6 digits),
   password_schema (min 10 chars), pincode_schema (6 digits), upi_id_schema, coordinates_schema (lat/lng),
   business_create_schema, property_create_schema, invite_create_schema,
   csv_import_row_schema (full_name, phone, joined_on, opening_due_rupees -> opening_due_paise BIGINT >= 0),
   admin_phone_change_schema (phone, reason).
2. Keep error codes/messages i18n-friendly and never use floating-point math for rupees->paise." \
    "console.log('[DEBUG] schema_issues', result.error?.issues)" \
    "- Valid/invalid phone, OTP, pincode, UPI ID, coordinates, password and rupees->paise conversion."

  seed apps/api/prisma/migrations/0002_identity_and_business/migration.sql <<'EOF'
-- SEED_PENDING
-- FILE PURPOSE: P1 tables, PostGIS index, partial unique constraints & RLS (TDR 1.3 Sections 4 & 6).
-- PROMPT FOR LLM IMPLEMENTATION:
-- 1. Create tables with UUIDv7 PKs (generated in app or DB default), created_at/updated_at TIMESTAMPTZ:
--    users, otp_requests, sessions, device_tokens, consents, businesses, properties, memberships,
--    import_jobs, import_rows, audit_logs. Use TEXT + CHECK for enums, BIGINT for paise, CITEXT for email.
-- 2. properties.location GEOGRAPHY(Point, 4326) with GiST index; index properties(city) and otp_requests(phone).
-- 3. memberships (TDR 1.3): property_id UUID NULL FK -> properties(id);
--    CHECK (role = 'owner' OR property_id IS NOT NULL);
--    UNIQUE INDEX on (property_id, user_id, role) WHERE property_id IS NOT NULL;
--    UNIQUE INDEX on (business_id, user_id, role) WHERE property_id IS NULL.
-- 4. Create non-superuser role messmate_app (NOT table owner) with least-privilege DML grants.
-- 5. ENABLE + FORCE ROW LEVEL SECURITY on tenant tables (businesses, properties, memberships,
--    import_jobs, import_rows, audit_logs) allowing rows matching:
--      current_setting('app.business_id', true)::uuid,
--      user_id = current_setting('app.user_id', true)::uuid (where applicable),
--      or current_setting('app.is_admin', true) = 'true'.
-- 6. Keep migration additive/backward-compatible (see TDR Section 9).
-- OFFLINE DOCKER TEST CASES:
-- - prisma migrate deploy succeeds on postgis/postgis:17-3.5 after 0001_enable_extensions.
-- - Duplicate phone, non-owner NULL property_id, and duplicate NULL-property owner row are rejected.
-- - As messmate_app, tenant A cannot read/write tenant B rows.
EOF

  ts_seed $a/common/security/crypto.util.ts \
    "Password hashing, OTP HMAC, UUIDv7, EdDSA JWT and refresh token helpers (TDR 1.3 Section 6)." \
"1. Argon2id (memoryCost 19 MiB, timeCost 2, parallelism 1) via argon2 package.
2. HMAC-SHA256 for 6-digit OTP codes using OTP_HMAC_SECRET (timing-safe compare).
3. EdDSA access JWT (15 min) via jose (JWT_PRIVATE_KEY / JWT_PUBLIC_KEY).
4. Opaque random refresh tokens (30 days) stored SHA-256 hashed; UUIDv7 generator for IDs.
5. Never log tokens, OTP codes, password hashes, or secrets." \
    "console.log('[DEBUG] token_sub', sub) // never log tokens or codes" \
    "- Argon2id verify, timing-safe OTP check, expired/tampered JWT rejected."

  ts_seed $a/common/guards/auth.guard.ts \
    "Authentication guard for Bearer JWT (mobile) and HttpOnly cookie + CSRF (platform web)." \
"1. Accept Authorization: Bearer <jwt> (mobile) OR HttpOnly access cookie (platform web).
2. For cookie-authenticated mutating requests, check Origin allowlist and signed double-submit X-CSRF-Token.
3. Load non-deleted user and attach req.auth = { user_id, is_platform_admin, session_id }." \
    "console.log('[DEBUG] auth_mode', mode)" \
    "- Missing/expired JWT returns 401; cookie write without valid X-CSRF-Token returns 403."

  ts_seed $a/common/guards/membership.guard.ts \
    "Tenant isolation, membership resolution & @require_permission decorator (TDR 1.3 Section 6)." \
"1. Wrap request work in a Prisma transaction calling set_config('app.business_id', bid, true)
   and set_config('app.user_id', uid, true) so PostgreSQL RLS is always scoped to the request.
2. Export @require_permission(perm) decorator. Owners hold all permissions; staff hold only granted
   ones and NEVER billing:write or reports:read; members access only their own records.
3. Return 404 (not 403) when accessing another tenant's resource so IDs do not leak." \
    "console.log('[DEBUG] role_perms', { role, permissions })" \
    "- Permission matrix for owner, staff, member, outsider; cross-tenant read returns 404."

  ts_seed $a/common/guards/admin.guard.ts \
    "Platform admin guard setting app.is_admin = 'true' inside transaction." \
"1. Verify req.auth.is_platform_admin === true (else throw 403 FORBIDDEN).
2. Set app.is_admin = 'true' via set_config(..., true) for admin queries." \
    "console.log('[DEBUG] admin_guard', req.auth?.user_id)" \
    "- Non-admin gets 403 on all /admin routes."

  ts_seed $a/common/audit/audit.service.ts \
    "Transactional audit log helper (TDR 1.3 Section 4)." \
"1. Export write_audit(tx, { actor_id, business_id, action, entity_type, entity_id, changes }).
2. Runs inside the caller's Prisma transaction so rolled-back mutations leave no audit row.
3. Mask phone numbers (keep last 4 digits only); strip tokens, OTPs, passwords, and ID numbers." \
    "console.log('[DEBUG] audit_action', action)" \
    "- Rolled-back transaction writes zero audit_logs rows; phone is masked."

  ts_seed $a/common/providers/otp.provider.ts \
    "OtpProvider interface with FakeOtpProvider and Msg91OtpProvider (TDR 1.3 Section 8.1)." \
"1. Interface send_otp(phone: string, code: string): Promise<void>.
2. FakeOtpProvider stores latest code in memory for tests; logs only when NODE_ENV === 'development'.
3. Msg91OtpProvider uses MSG91_AUTH_KEY and MSG91_TEMPLATE_ID (DLT). No WhatsApp fallback.
4. Throw at startup if OTP_PROVIDER === 'fake' and NODE_ENV === 'production'." \
    "console.log('[DEBUG] otp_provider', provider_name)" \
    "- Fake records OTP in memory; production + fake throws at boot."

  ts_seed $a/common/providers/storage.provider.ts \
    "StorageProvider interface for pre-signed S3 uploads and local dev uploads (TDR 1.3 Section 6)." \
"1. create_upload_url({ key, content_type, max_bytes }) and read_object(key).
2. S3StorageProvider (AWS SDK v3, private bucket, ap-south-1) + LocalStorageProvider (signed expiring
   PUT route /api/v1/dev-uploads/:key, disabled in production).
3. Server-generated UUID keys only; max 5 MB; CSV MIME/extension only for P1 imports; block path traversal." \
    "console.log('[DEBUG] s3_key', key)" \
    "- Path traversal, oversize (>5 MB), wrong content_type and expired URL are rejected."

  ts_seed $m/auth/auth.module.ts "NestJS AuthModule wiring AuthController, AuthService and OtpProvider." \
    "1. Register controller/service and export AuthGuard dependencies." "console.log('AuthModule')" "- Module compiles."
  ts_seed $m/auth/auth.controller.ts "Public/auth REST endpoints under /api/v1/auth." \
    "1. Implement POST /otp-requests, /sessions, /password-sessions, /token-refreshes and DELETE /sessions/current.
2. Validate bodies with Zod; set HttpOnly + Secure + SameSite=Lax cookies when web client requests cookie mode." \
    "console.log('[DEBUG] auth_route', path)" "- Full OTP sign-in returns access_token + refresh_token."
  ts_seed $m/auth/auth.service.ts "OTP rate limiting, user auto-creation, password auth & rotating refresh tokens." \
    "1. 6-digit OTP, 5 min expiry, max 5 attempts; 3 sends per phone per 15 min + IP limits in Valkey.
2. First verified OTP sign-in creates users row. Passwords checked via Argon2id.
3. Refresh rotation: reusing an already-rotated token revokes the entire session family." \
    "console.log('[DEBUG] otp_attempts', attempts)" "- Expiry, lockout, rate limit, refresh reuse revocation, wrong password."

  ts_seed $m/users/users.module.ts "NestJS UsersModule." "1. Wire UsersController & UsersService." "console.log('UsersModule')" "- Module compiles."
  ts_seed $m/users/users.controller.ts "GET/PATCH/DELETE /users/me and POST/DELETE /users/me/consents." \
    "1. Match P1 contract; PATCH supports full_name, language (en|hi), password (10+ chars)." \
    "console.log('[DEBUG] user_id', user_id)" "- Profile update & consent grant/withdraw persist."
  ts_seed $m/users/users.service.ts "Profile, DPDP/guardian consent & OTP-confirmed soft deletion." \
    "1. Under-18 users require active guardian consent before joining a business/property.
2. DELETE /users/me verifies a fresh OTP, sets deleted_at, revokes all sessions, returns deletion_due_on (+30 days)." \
    "console.log('[DEBUG] consent_purpose', purpose)" "- Deleted user cannot refresh; minor without guardian consent blocked."

  ts_seed $m/businesses/businesses.module.ts "NestJS BusinessesModule." "1. Wire controller & service." "console.log('BusinessesModule')" "- Module compiles."
  ts_seed $m/businesses/businesses.controller.ts "POST /businesses, GET/PATCH B, GET/POST B/properties." \
    "1. Validate pincode, coordinates and UPI ID (stored only in P1; used from P3)." \
    "console.log('[DEBUG] business_id', business_id)" "- Non-owner PATCH fails; cross-tenant GET returns 404."
  ts_seed $m/businesses/businesses.service.ts "Business registration creating pre-property owner membership (TDR 1.3)." \
    "1. Inside one transaction create businesses row (verification_status='pending') AND creator's
   memberships row with role='owner', property_id=null, status='active'.
2. Write audit log for business creation and property creation." \
    "console.log('[DEBUG] verification_status', status)" "- New owner exists with property_id=null before any property is added."

  ts_seed $m/members/members.module.ts "NestJS MembersModule." "1. Wire controller & service." "console.log('MembersModule')" "- Module compiles."
  ts_seed $m/members/members.controller.ts "Invites, invite acceptance, join requests, memberships & uploads." \
    "1. Implement POST B/invites, POST /invites/:membership_id/acceptances (TDR 1.3), POST /join-requests,
   GET B/memberships (?status&role), PATCH B/memberships/:id, POST B/uploads." \
    "console.log('[DEBUG] membership_status', status)" "- Invite flow, join approval, upload URL creation."
  ts_seed $m/members/members.service.ts "Membership lifecycle, staff permission guardrails & last-owner protection." \
    "1. POST B/invites finds/creates user by phone, inserts membership status='invited' with property_id required
   for staff/member, returns { membership_id, invite_url: 'messmate://invite/' + membership_id }.
2. POST /invites/:membership_id/acceptances verifies authenticated caller matches invited user_id
   and status === 'invited'; sets status='active', joined_on=today (IST).
3. Reject granting billing:write or reports:read to staff. Never allow removing the last active owner." \
    "console.log('[DEBUG] invite_membership', membership_id)" "- Wrong user cannot accept; duplicate accept fails 409; last owner protected."

  ts_seed $m/imports/imports.module.ts "NestJS ImportsModule." "1. Wire controller & service." "console.log('ImportsModule')" "- Module compiles."
  ts_seed $m/imports/imports.controller.ts "POST B/import-jobs, GET B/import-jobs/:id, PATCH rows/:row_id, POST approvals." \
    "1. Parse CSV inline in P1 (max 500 rows; BullMQ worker arrives in P2)." \
    "console.log('[DEBUG] import_job_id', job_id)" "- Bad phone, duplicate row, >500 rows rejected."
  ts_seed $m/imports/imports.service.ts "CSV parser, review & atomic approval with deferred opening dues (TDR 1.3)." \
    "1. Neutralise spreadsheet formula cells (prefix/treat as plain text). Validate columns:
   full_name, phone, joined_on, opening_due_rupees. Store opening_due_paise (BIGINT >= 0) in import_rows.parsed_data.
2. Nothing goes live before owner approval.
3. Approval runs in one idempotent transaction: create/activate memberships, mark rows imported,
   RETAIN opening_due_paise on import_rows.parsed_data for P3 ledger posting (entry_type='opening')." \
    "console.log('[DEBUG] import_rows', row_count)" "- Double approval is safe/idempotent; opening_due_paise preserved."

  ts_seed $m/admin/admin.module.ts "NestJS AdminModule." "1. Wire controller & service with AdminGuard." "console.log('AdminModule')" "- Module compiles."
  ts_seed $m/admin/admin.controller.ts "Platform admin endpoints (used by Next.js /admin/* control panel)." \
    "1. GET /admin/businesses (?verification_status), PATCH /admin/businesses/:id,
   PATCH /admin/users/:id/phone ({phone, reason} -> TDR 1.3), GET /admin/audit-logs." \
    "console.log('[DEBUG] admin_route', path)" "- Non-admin gets 403; phone conflict returns 409."
  ts_seed $m/admin/admin.service.ts "Business verification, admin phone change & audit log queries." \
    "1. Every mutation writes an audit_logs entry inside the same transaction with reason.
2. PATCH /admin/users/:id/phone checks phone uniqueness, updates phone, and revokes all active sessions." \
    "console.log('[DEBUG] sessions_revoked', count)" "- Old refresh token fails after phone change; audit entry written."

  ts_seed $a/cli/make-admin.ts "CLI command to grant is_platform_admin by phone (idempotent, audited)." \
    "1. Run via: pnpm --filter @messmate/api exec ts-node src/cli/make-admin.ts +91XXXXXXXXXX
   (or node dist/cli/make-admin.js +91XXXXXXXXXX). Exit non-zero if phone not found; write audit log." \
    "console.log('[DEBUG] granted', ok)" "- Unknown phone exits non-zero; re-running is idempotent."

  ts_seed apps/api/tests/auth.spec.ts "Integration tests for OTP, password, JWT, refresh reuse & account deletion." \
    "1. Real Postgres + Valkey, FakeOtpProvider. Cover lockout, rate limit, refresh rotation/reuse, minor consent." \
    "console.log(res.body)" "- Passes offline in docker-compose.test.yml."
  ts_seed apps/api/tests/tenancy-rls.spec.ts "PostgreSQL RLS isolation tests running as messmate_app role." \
    "1. Verify business A cannot read/update business B rows, and owner can exist with property_id=null." \
    "console.log(rows)" "- Passes offline in docker-compose.test.yml."
  ts_seed apps/api/tests/members.spec.ts "Integration tests for invites, acceptance, join requests & staff permissions." \
    "1. Cover wrong-user accept, double accept, last-owner guard, staff forbidden from billing:write/reports:read." \
    "console.log(res.body)" "- Passes offline in docker-compose.test.yml."
  ts_seed apps/api/tests/imports.spec.ts "Integration tests for CSV parsing, validation, formula safety & double approval." \
    "1. Confirm opening_due_paise is persisted in import_rows.parsed_data and double approval is idempotent." \
    "console.log(res.body)" "- Passes offline in docker-compose.test.yml."
  ts_seed apps/api/tests/admin.spec.ts "Integration tests for admin verification, phone change & audit log." \
    "1. Non-admin gets 403; phone change revokes sessions & logs masked audit row." \
    "console.log(res.body)" "- Passes offline in docker-compose.test.yml."

  seed apps/api/tests/hurl/p1-smoke.hurl <<'EOF'
# SEED_PENDING
# FILE PURPOSE: Hurl smoke test for P1 OTP sign-in and /users/me against running API.
# PROMPT FOR LLM IMPLEMENTATION:
# 1. Verify /api/v1/health returns 200, unauthenticated /api/v1/users/me returns 401 in TDR error shape.
EOF
}

guide_abhishek() {
  cat <<'EOF'

ALSO UPDATE THESE P0 FILES (yours only):
  apps/api/package.json (add: argon2, jose, @aws-sdk/client-s3, @aws-sdk/s3-request-presigner,
                         csv-parse, multer, uuid, @types/multer)
  apps/api/prisma/schema.prisma (mirror 0002_identity_and_business models)
  apps/api/src/config/env.schema.ts (JWT_*, OTP_HMAC_SECRET, OTP_PROVIDER, MSG91_*,
                                     AWS_REGION, S3_BUCKET, STORAGE_PROVIDER)
  apps/api/src/app.module.ts (import Auth, Users, Businesses, Members, Imports, Admin modules)
  .env.example, docker-compose.yml, docker-compose.test.yml

GUIDE (Abhishek — API, Prisma, RLS & tests):
  1. Order: shared schemas -> 0002 migration + schema.prisma -> crypto/guards/audit/providers
     -> auth -> users -> businesses -> members -> imports -> admin -> CLI -> tests.
  2. Delete every SEED_PENDING marker once implemented.
  3. Test & submit:
       bash scripts/P1.sh test
       bash scripts/P1.sh submit "feat(api): add identity, businesses, members and imports"
EOF
}

# ---------------------------------------------------------------- Harshlata slice
mobile_screen() {
  ts_seed "apps/mobile/$1" "$2" "$3
- All text via i18next (en, hi); loading, empty, error and offline states; >= 48x48 touch targets.
- NO owner subscription purchase buttons or checkout links inside the mobile app (PDR 9.2)." \
    "console.log('[DEBUG] screen_state', state)" "$4"
}

seed_harshlata() {
  step "Seeding Harshlata's $PHASE slice (mobile auth/owner/members, platform web admin & tests)"
  local s=apps/mobile/src

  ts_seed $s/api/http.ts "Typed mobile HTTP wrapper with single-flight token refresh." \
"1. Injects Bearer access token; unwraps { data }; maps error.code for i18n.
2. On 401, triggers ONE shared refresh promise for concurrent requests; if refresh fails, signs out." \
    "console.log('[DEBUG] http_status', res.status) // never log tokens" \
    "- Two parallel 401s trigger exactly one /auth/token-refreshes call."
  ts_seed $s/api/auth.ts "Typed client calls for /auth/* and /users/me* endpoints." \
    "1. Match P1 contract paths, methods and snake_case JSON keys." "console.log('[DEBUG] auth_call', path)" "- Unit test per call."
  ts_seed $s/api/business.ts "Typed client calls for /businesses*, /invites*, /join-requests, /memberships*, /uploads, /import-jobs*." \
    "1. Match P1 contract paths, methods and snake_case JSON keys." "console.log('[DEBUG] biz_call', path)" "- Unit test per call."
  ts_seed $s/store/session.ts "Zustand session store with SecureStore persistence & role switcher." \
"1. Store tokens ONLY in expo-secure-store (never AsyncStorage).
2. Track active_membership_id for users with multiple roles/businesses.
3. restore(), sign_in(), sign_out() (clears SecureStore AND TanStack Query cache)." \
    "console.log('[DEBUG] signed_in', Boolean(user))" "- App restart restores session; sign out clears storage & cache."

  mobile_screen "app/(auth)/language.tsx" "S01 language picker." \
    "1. Choose English or Hindi and persist selection." "- Choice persists across restarts."
  mobile_screen "app/(auth)/phone.tsx" "S02 phone entry and S04 password sign-in." \
    "1. Validate +91 phone via @messmate/shared/schemas/p1; send OTP or switch to password sign-in." "- Invalid phone blocks submit."
  mobile_screen "app/(auth)/otp.tsx" "S03 6-digit OTP verification." \
    "1. 6 digits, resend countdown timer, remaining-attempts error message." "- Wrong code shows translated error."
  mobile_screen "app/(auth)/onboarding.tsx" "S05/S06 name, DOB, consent & role choice." \
    "1. Full name, DOB, privacy consent; require guardian consent if under 18; then owner or join." "- Cannot continue without consent."
  mobile_screen "app/(auth)/invite/[membership_id].tsx" "M16 accept invite (deep link messmate://invite/{membership_id})." \
    "1. Preserve membership_id through sign-in, confirm details, POST /invites/{membership_id}/acceptances." "- Already-accepted or wrong-phone message."
  mobile_screen "app/profile.tsx" "S07-S11 profile, password, consents, delete account & role switcher." \
    "1. Delete account requires fresh OTP and explicit confirmation." "- Switching role updates active workspace."
  mobile_screen "app/(owner)/setup.tsx" "O01 and O27 business & property setup wizard." \
    "1. Business name/kind -> property address with optional location permission -> optional UPI ID." "- Denied location permission still completes."
  mobile_screen "app/(owner)/members/index.tsx" "O08 and O11 members & join requests list." \
    "1. Status badges with icon + text (never color alone); approve/reject pending requests." "- Approving updates list."
  mobile_screen "app/(owner)/members/[id].tsx" "O09 and O28 member detail & staff permission toggles." \
    "1. Permission switches for staff only (never show billing:write or reports:read)." "- Staff cannot open this screen."
  mobile_screen "app/(owner)/members/invite.tsx" "O10 invite member or staff." \
    "1. Form calls POST B/invites, shows share sheet and QR code for invite_url." "- Share sheet receives invite_url."
  mobile_screen "app/(owner)/import.tsx" "O32 and O33 CSV import & row review." \
    "1. Pick CSV, request pre-signed upload URL, upload, inspect/fix error rows (incl. opening_due_rupees), approve." "- Approve disabled while errors remain."

  ts_seed apps/web/src/lib/admin-api.ts \
    "Platform web API client for Admin Control Panel (HttpOnly cookie + X-CSRF-Token)." \
"1. Reads API_URL at runtime; forwards credentials and X-CSRF-Token on mutating requests.
2. Typed calls for GET /admin/businesses, PATCH /admin/businesses/:id, PATCH /admin/users/:id/phone,
   and GET /admin/audit-logs. Scope strictly to Platform Admin (zero mess/PG ops on web)." \
    "console.log('[DEBUG] admin_status', res.status)" "- CSRF header sent on PATCH."
  ts_seed apps/web/src/app/admin/businesses/page.tsx \
    "A01-A04 Admin business verification & phone-number change screen (platform web)." \
"1. Filter by verification_status; approve/reject/suspend with mandatory reason.
2. Admin-assisted phone change dialog calling PATCH /admin/users/:id/phone with reason." \
    "console.log('[DEBUG] filter', verification_status)" "- Non-admin redirected; reason required."
  ts_seed apps/web/src/app/admin/audit-logs/page.tsx \
    "A10 Admin paginated audit log viewer (platform web)." \
    "1. Cursor-paginated table with action, entity_type, actor, masked changes & timestamp." \
    "console.log('[DEBUG] log_count', rows.length)" "- Loading, empty and error states."

  ts_seed apps/mobile/tests/auth-flow.test.tsx "Mobile auth & session unit tests." \
    "1. Mock API; test OTP sign-in, single-flight refresh, sign out, and invite deep link." "console.log('auth test')" "- Passes offline."
  ts_seed apps/mobile/tests/members.test.tsx "Mobile owner & import flow unit tests." \
    "1. Cover invite share, join approval, import review disabled on errors, role-based visibility." "console.log('members test')" "- Passes offline."
  ts_seed apps/web/tests/e2e/admin.spec.ts "Playwright E2E tests for platform web /admin/businesses and /admin/audit-logs." \
    "1. Cover pending filter, verify/reject with reason, phone change modal, audit log pagination." "console.log('e2e admin')" "- Passes with mocked/local API."
}

guide_harshlata() {
  cat <<'EOF'

ALSO UPDATE THESE P0 FILES (yours only):
  apps/mobile/package.json (use pnpm + npx expo install: expo-secure-store, expo-location,
                            expo-document-picker, expo-linking, react-native-svg,
                            @tanstack/react-query, zustand, react-hook-form, zod, react-native-qrcode-svg)
  apps/mobile/app.config.ts (scheme "messmate", location permission copy)
  apps/mobile/app/_layout.tsx (providers & role-based route guard)
  apps/mobile/app/index.tsx (redirect by session & active role)
  packages/shared/src/locales/en.json and hi.json (keep exact key parity!)
  apps/web/src/app/admin/page.tsx (link to /admin/businesses and /admin/audit-logs)

NOTE: Do NOT run `npm ci` / `npm install` inside apps/mobile (would create a rogue lockfile).
      Use `pnpm install` at repo root and `pnpm --filter` for workspace commands.

GUIDE (Harshlata — mobile, platform web admin & tests):
  1. Order: http -> api -> session store -> auth screens -> owner screens -> web admin -> tests.
  2. Delete every SEED_PENDING marker once implemented.
  3. Test & submit:
       bash scripts/P1.sh test
       bash scripts/P1.sh submit "feat(clients): add P1 sign-in, setup, members and admin screens"
EOF
}

# ---------------------------------------------------------------- quality gates
check_tooling() {
  step "Development tools & SWE integration status"
  local tool status_note
  for tool in git gh node pnpm docker pre-commit gitleaks hadolint actionlint trivy k6 maestro; do
    if has_cmd "$tool"; then
      status_note="installed"
      if [[ "$tool" == "gh" ]]; then
        if gh auth status >/dev/null 2>&1; then status_note="installed (authenticated)"; else status_note="installed (not logged in)"; fi
      fi
      printf '  [OK]      %-12s %s\n' "$tool" "$status_note"
    else
      printf '  [MISSING] %-12s (optional/install for full local gates)\n' "$tool"
    fi
  done
}

check_pending_markers() {
  local hits
  hits="$(git grep --untracked -n "SEED_PENDING" -- . ':!scripts' ':!plandoc' 2>/dev/null || true)"
  if [[ -n "$hits" ]]; then
    echo "$hits"
    return 1
  fi
  return 0
}

check_sensitive_files() {
  local flagged
  flagged="$(git ls-files --cached --others --exclude-standard | grep -E '(^|/)\.env(\.|$)|\.pem$|\.key$|\.keystore$|\.jks$|\.p8$|\.p12$|\.mobileprovision$|google-services\.json$|GoogleService-Info\.plist$' | grep -v '\.env\.example$' || true)"
  if [[ -n "$flagged" ]]; then
    warn "Sensitive files detected in working tree (do NOT commit):"
    echo "$flagged"
    return 1
  fi
  return 0
}

record_gate() {
  local label="$1" outcome="$2"
  case "$outcome" in
    pass) TEST_PASS=$((TEST_PASS + 1)); ok   "$label" ;;
    fail) TEST_FAIL=$((TEST_FAIL + 1)); warn "FAIL: $label" ;;
    skip) TEST_SKIP=$((TEST_SKIP + 1)); echo "[SKIP] $label" ;;
  esac
}

run_phase_tests() {
  local skip_docker=0 strict_seed=0
  for arg in "$@"; do
    case "$arg" in
      --skip-docker) skip_docker=1 ;;
      --strict-seed) strict_seed=1 ;;
      *) die "Unknown test flag: $arg" ;;
    esac
  done

  TEST_PASS=0
  TEST_FAIL=0
  TEST_SKIP=0

  step "Running $PHASE quality & test pipeline"

  if check_sensitive_files; then
    record_gate "Sensitive file check" pass
  else
    record_gate "Sensitive file check" fail
  fi

  local pending_hits
  pending_hits="$(check_pending_markers || true)"
  if [[ -z "$pending_hits" ]]; then
    record_gate "SEED_PENDING marker check (none left)" pass
  else
    echo "$pending_hits"
    if [[ "$strict_seed" -eq 1 ]]; then
      record_gate "SEED_PENDING marker check" fail
    else
      record_gate "SEED_PENDING marker check (markers still remain)" skip
    fi
  fi

  if has_cmd gitleaks; then
    if gitleaks dir . --no-banner; then record_gate "gitleaks secret scan" pass; else record_gate "gitleaks secret scan" fail; fi
  else
    record_gate "gitleaks secret scan (gitleaks not installed)" skip
  fi

  if has_cmd hadolint && [[ -d infra/docker ]] && find infra/docker -name '*.Dockerfile' | grep -q .; then
    if find infra/docker -name '*.Dockerfile' -exec hadolint {} +; then
      record_gate "hadolint Dockerfile lint" pass
    else
      record_gate "hadolint Dockerfile lint" fail
    fi
  else
    record_gate "hadolint Dockerfile lint (skipped: tool or Dockerfiles missing)" skip
  fi

  if has_cmd actionlint && [[ -d .github/workflows ]] && find .github/workflows -name '*.yml' -o -name '*.yaml' | grep -q .; then
    if actionlint; then record_gate "actionlint CI workflow lint" pass; else record_gate "actionlint CI workflow lint" fail; fi
  else
    record_gate "actionlint CI workflow lint (skipped: tool or workflows missing)" skip
  fi

  if has_cmd pre-commit && [[ -f .pre-commit-config.yaml ]]; then
    if pre-commit run --all-files; then
      record_gate "pre-commit all-files checks" pass
    else
      record_gate "pre-commit all-files checks" fail
    fi
  else
    record_gate "pre-commit checks (skipped: tool or config missing)" skip
  fi

  if [[ -f package.json ]] && has_cmd pnpm && [[ -d node_modules ]]; then
    if pnpm lint; then record_gate "pnpm lint" pass; else record_gate "pnpm lint" fail; fi
    if [[ -x node_modules/.bin/prettier ]]; then
      if pnpm format:check; then record_gate "prettier format check" pass; else record_gate "prettier format check" fail; fi
    else
      record_gate "prettier format check (skipped: prettier not installed yet)" skip
    fi
    if pnpm --filter @messmate/api db:generate && pnpm typecheck; then
      record_gate "pnpm typecheck (with shared build + prisma generate)" pass
    else
      record_gate "pnpm typecheck (with shared build + prisma generate)" fail
    fi
  else
    record_gate "pnpm lint / prettier / typecheck (skipped: package.json or node_modules missing)" skip
  fi

  if [[ "$skip_docker" -eq 0 ]] && has_cmd docker && [[ -f docker-compose.yml ]]; then
    if [[ -f .env ]]; then
      if docker compose config -q; then record_gate "docker compose config" pass; else record_gate "docker compose config" fail; fi
    else
      record_gate "docker compose config (skipped: .env not created yet)" skip
    fi
  else
    record_gate "docker compose config (skipped)" skip
  fi

  if [[ "$skip_docker" -eq 0 ]] && has_cmd docker && [[ -f docker-compose.test.yml ]]; then
    info "Running offline Docker test suite (docker-compose.test.yml)..."
    local docker_rc=0
    docker compose -f docker-compose.test.yml build || docker_rc=$?
    if [[ "$docker_rc" -eq 0 ]]; then
      docker compose -f docker-compose.test.yml run --rm tests || docker_rc=$?
    fi
    docker compose -f docker-compose.test.yml down -v >/dev/null 2>&1 || true
    if [[ "$docker_rc" -eq 0 ]]; then
      record_gate "Offline Docker test suite" pass
    else
      record_gate "Offline Docker test suite" fail
    fi
  else
    record_gate "Offline Docker test suite (skipped: docker or docker-compose.test.yml missing)" skip
  fi

  if has_cmd trivy; then
    local trivy_ok=1
    if [[ -f pnpm-lock.yaml ]]; then
      if ! trivy fs --scanners vuln --severity HIGH,CRITICAL --timeout 2m --exit-code 1 pnpm-lock.yaml; then
        trivy_ok=0
      fi
    fi
    if [[ -d infra/docker ]]; then
      if ! trivy config --severity HIGH,CRITICAL --timeout 2m --exit-code 1 infra/docker; then
        trivy_ok=0
      fi
    fi
    if [[ "$trivy_ok" -eq 1 ]]; then
      record_gate "trivy vuln/misconfig scan" pass
    else
      record_gate "trivy vuln/misconfig scan" fail
    fi
  else
    record_gate "trivy vuln/misconfig scan (trivy not installed)" skip
  fi

  printf '\n--- %s Test Summary: %d passed | %d failed | %d skipped ---\n' "$PHASE" "$TEST_PASS" "$TEST_FAIL" "$TEST_SKIP"
  if [[ "$TEST_FAIL" -gt 0 ]]; then
    return 1
  fi
  return 0
}

# ---------------------------------------------------------------- submit (commit & push)
submit_branch() {
  local commit_msg="${1:-}"
  require_origin
  local current_branch
  current_branch="$(git branch --show-current)"
  [[ -n "$current_branch" ]] || die "Detached HEAD. Switch to a branch first."

  if [[ "$current_branch" == "$BRANCH_MAIN" ]]; then
    die "Direct submit to '$BRANCH_MAIN' is blocked. Switch to '$BRANCH_ABHISHEK', '$BRANCH_HARSHLATA', or '$BRANCH_INTEGRATION' first."
  fi

  step "Submit '$current_branch' to GitHub"

  check_sensitive_files || die "Remove or gitignore sensitive files before submitting."

  if ! check_pending_markers; then
    if [[ -t 0 ]]; then
      read -rp "SEED_PENDING markers remain. Submit anyway as WIP? [y/N]: " wip_ok
      [[ "$wip_ok" =~ ^[Yy]$ ]] || die "Submission cancelled. Finish the files listed above first."
    else
      die "SEED_PENDING markers remain. Resolve them before non-interactive submit."
    fi
  fi

  if ! run_phase_tests; then
    die "Quality/test gate failed. Fix the failures above before submitting."
  fi

  if [[ -n "$(git status --porcelain)" ]]; then
    git add -A
    echo
    info "Staged changes:"
    git diff --cached --stat
    if [[ -z "$commit_msg" ]]; then
      if [[ -t 0 ]]; then
        local default_msg="feat(p1): update $current_branch"
        if [[ "$current_branch" == "$BRANCH_ABHISHEK" ]]; then default_msg="feat(api): add identity, businesses, members and imports"; fi
        if [[ "$current_branch" == "$BRANCH_HARSHLATA" ]]; then default_msg="feat(clients): add P1 sign-in, setup, members and admin screens"; fi
        read -rp "Commit message [$default_msg]: " input_msg
        commit_msg="${input_msg:-$default_msg}"
      else
        die "Provide a commit message: bash scripts/P1.sh submit \"type(scope): summary\""
      fi
    fi

    if ! [[ "$commit_msg" =~ ^(feat|fix|chore|docs|style|refactor|perf|test|build|ci)(\([a-z0-9_-]+\))?:\ .+ ]]; then
      warn "Commit message does not match Conventional Commits (type(scope): summary)."
      if [[ -t 0 ]]; then
        read -rp "Use it anyway? [y/N]: " cc_ok
        [[ "$cc_ok" =~ ^[Yy]$ ]] || die "Submission cancelled."
      else
        die "Invalid conventional commit message: $commit_msg"
      fi
    fi

    git commit -m "$commit_msg"
  else
    info "Working tree clean; pushing existing commits on '$current_branch'."
  fi

  git fetch --prune origin || die "Cannot reach 'origin' (check internet/DNS). Then run Submit again."
  if has_ref "refs/remotes/origin/$current_branch"; then
    info "Pulling latest updates from origin/$current_branch (rebase)..."
    if ! git pull --rebase origin "$current_branch"; then
      if [[ -d .git/rebase-merge || -d .git/rebase-apply ]]; then
        die "Rebase conflict. Resolve it, then run Submit again."
      else
        die "Pull failed (check internet/DNS). Then run Submit again."
      fi
    fi
  fi

  info "Pushing '$current_branch' to origin/$current_branch..."
  git push -u origin "$current_branch" || die "Push failed (check internet/DNS or remote permissions)."
  ok "Submitted '$current_branch' to GitHub."

  local repo_url
  repo_url="$(origin_https_url)"
  echo "Remote branch: $repo_url/tree/$current_branch"

  if has_cmd gh && gh auth status >/dev/null 2>&1; then
    echo "Recent CI runs for '$current_branch':"
    gh run list --branch "$current_branch" --limit 3 || true
  fi
}

# ---------------------------------------------------------------- integration
integrate() {
  local auto_push=0
  if [[ "${1:-}" == "--push" ]]; then auto_push=1; fi

  require_clean_tree
  fetch_origin
  ensure_origin_main
  ensure_p0_merged

  step "Checking required branches on GitHub (origin)"
  for b in "$BRANCH_ABHISHEK" "$BRANCH_HARSHLATA"; do
    has_ref "refs/remotes/origin/$b" || die "origin/$b is not pushed yet. Ask your partner to run Submit first."
    ok "Found origin/$b ($(git rev-parse --short "origin/$b"))"
  done

  step "Switching to integration branch '$BRANCH_INTEGRATION' and pulling latest from GitHub"
  switch_to_branch "$BRANCH_INTEGRATION"
  if has_ref "refs/remotes/origin/$BRANCH_INTEGRATION"; then
    git pull --ff-only origin "$BRANCH_INTEGRATION" || warn "Could not fast-forward '$BRANCH_INTEGRATION'; continuing merge."
  fi

  for b in "origin/$BRANCH_MAIN" "origin/$BRANCH_ABHISHEK" "origin/$BRANCH_HARSHLATA"; do
    step "Integrating $b into $BRANCH_INTEGRATION"
    if ! git merge --no-ff --no-edit "$b"; then
      echo
      warn "MERGE CONFLICT while merging $b."
      echo "Resolve conflicts, then run:"
      echo "  git add -A && git commit"
      echo "  bash scripts/P1.sh integrate"
      exit 1
    fi
  done

  if ! check_pending_markers; then
    warn "Unfinished SEED_PENDING files remain above."
  fi

  project_info

  if ! run_phase_tests; then
    warn "Integration tests reported failures. Fix them on '$BRANCH_INTEGRATION' before pushing/opening a PR."
    exit 1
  fi

  cat <<'EOF'

================ P1 INTEGRATION CHECKLIST ================
  [ ] Sign up by OTP, set password, sign out, sign in with password
  [ ] Owner creates business (property_id=null membership) then adds property
  [ ] Platform admin verifies business on web /admin/businesses (audited)
  [ ] Admin phone change revokes old sessions & writes masked audit log
  [ ] Second phone accepts invite via /invites/{membership_id}/acceptances
  [ ] Join request stays pending until owner approves
  [ ] Staff cannot access owner-only screens or billing:write / reports:read
  [ ] Owner A cannot see Owner B (404 + PostgreSQL RLS as messmate_app)
  [ ] CSV import: formula cells safe, errors fixed, double approval idempotent,
      opening_due_paise retained on import_rows.parsed_data for P3
  [ ] Account deletion requires OTP and revokes all sessions
  [ ] NO owner subscription buy button or checkout link inside mobile app
  [ ] Grant local admin after first sign-in:
      docker compose exec api node dist/cli/make-admin.js +91XXXXXXXXXX
==========================================================
EOF

  local do_push=$auto_push
  if [[ "$do_push" -eq 0 && -t 0 ]]; then
    read -rp "Push integrated branch '$BRANCH_INTEGRATION' to GitHub now? [Y/n]: " push_ans
    if [[ ! "$push_ans" =~ ^[Nn]$ ]]; then do_push=1; fi
  fi

  if [[ "$do_push" -eq 1 ]]; then
    git push -u origin "$BRANCH_INTEGRATION"
    ok "Pushed '$BRANCH_INTEGRATION' to origin/$BRANCH_INTEGRATION."

    local repo_url
    repo_url="$(origin_https_url)"
    if has_cmd gh && gh auth status >/dev/null 2>&1; then
      if gh pr view "$BRANCH_INTEGRATION" >/dev/null 2>&1; then
        ok "Pull request already open for '$BRANCH_INTEGRATION':"
        gh pr view "$BRANCH_INTEGRATION" --web=false --json url -q .url || true
      elif [[ -t 0 ]]; then
        read -rp "Open a GitHub Pull Request ($BRANCH_INTEGRATION -> $BRANCH_MAIN) via gh? [Y/n]: " pr_ans
        if [[ ! "$pr_ans" =~ ^[Nn]$ ]]; then
          gh pr create --base "$BRANCH_MAIN" --head "$BRANCH_INTEGRATION" \
            --title "feat(p1): integrate identity, businesses, members and imports" \
            --body "Integrates \`$BRANCH_ABHISHEK\` and \`$BRANCH_HARSHLATA\` into \`$BRANCH_INTEGRATION\`. Verified offline via \`scripts/P1.sh\`."
        fi
      fi
    else
      echo "Open PR manually: $repo_url/compare/$BRANCH_MAIN...$BRANCH_INTEGRATION?expand=1"
    fi
  fi

  cat <<EOF

After PR review & green CI, merge to '$BRANCH_MAIN' and tag:
  git switch $BRANCH_MAIN && git pull --ff-only origin $BRANCH_MAIN
  git tag -a $PHASE_TAG -m "$PHASE: Identity, businesses and members"
  git push origin $PHASE_TAG
EOF
}

# ---------------------------------------------------------------- status
show_status() {
  step "$PHASE Repository & Workflow Status"
  local cur
  cur="$(git branch --show-current || echo 'DETACHED')"
  echo "Current branch : $cur"
  echo "Working tree   : $([[ -z "$(git status --porcelain)" ]] && echo 'clean' || echo 'dirty (uncommitted changes)')"

  if git remote get-url origin >/dev/null 2>&1; then
    echo "Origin         : $(git remote get-url origin)"
    echo
    echo "Branch refs:"
    for ref in "refs/heads/$BRANCH_MAIN" "refs/remotes/origin/$BRANCH_MAIN" \
               "refs/remotes/origin/$BRANCH_ABHISHEK" \
               "refs/remotes/origin/$BRANCH_HARSHLATA" \
               "refs/remotes/origin/$BRANCH_INTEGRATION"; do
      if has_ref "$ref"; then
        printf '  [OK]      %-34s %s\n' "$ref" "$(git rev-parse --short "$ref")"
      else
        printf '  [ABSENT]  %s\n' "$ref"
      fi
    done
  else
    warn "No 'origin' remote configured."
  fi

  echo
  local pending_count
  pending_count="$({ git grep --untracked -l "SEED_PENDING" -- . ':!scripts' ':!plandoc' 2>/dev/null || true; } | wc -l | tr -d ' ')"
  echo "Files with SEED_PENDING: $pending_count"

  check_tooling

  if has_cmd gh && gh auth status >/dev/null 2>&1; then
    step "Latest GitHub Actions Runs"
    gh run list --limit 5 || true
  fi
}

# ---------------------------------------------------------------- menu / CLI
run_menu() {
  while true; do
    cat <<EOF

======================================================
  MessMate — $PHASE Continuous Workflow Menu
  Current branch: $(git branch --show-current 2>/dev/null || echo 'detached')
======================================================
  1) Abhishek     — Seed/switch backend API, Prisma, RLS & tests ($BRANCH_ABHISHEK)
  2) Harshlata    — Seed/switch mobile, platform web admin & tests ($BRANCH_HARSHLATA)
  3) Test phase   — Run full quality, security & Docker tests
  4) Submit       — Run gates, commit & push current branch to GitHub
  5) Integration  — Pull GitHub branches, merge into $BRANCH_INTEGRATION, test & PR
  6) Status       — Branch sync, SEED_PENDING count & dev tools
  7) Init info    — One-time command to add P1.sh to $BRANCH_MAIN
  0) Exit
EOF
    read -rp "Choose 0-7: " choice
    case "$choice" in
      1)
        require_clean_tree; fetch_origin; ensure_origin_main; ensure_p0_merged
        FILES=(); switch_to_branch "$BRANCH_ABHISHEK"; seed_abhishek
        project_info; list_seeded_files; guide_abhishek
        ;;
      2)
        require_clean_tree; fetch_origin; ensure_origin_main; ensure_p0_merged
        FILES=(); switch_to_branch "$BRANCH_HARSHLATA"; seed_harshlata
        project_info; list_seeded_files; guide_harshlata
        ;;
      3)
        read -rp "Include offline Docker tests? [Y/n]: " docker_ans
        if [[ "$docker_ans" =~ ^[Nn]$ ]]; then
          run_phase_tests --skip-docker || true
        else
          run_phase_tests || true
        fi
        ;;
      4) submit_branch || true ;;
      5) integrate || true ;;
      6) show_status || true ;;
      7) init_script || true ;;
      0|q|Q) echo "Bye!"; exit 0 ;;
      *) warn "Invalid choice: $choice" ;;
    esac
  done
}

require_repo

case "${1:-menu}" in
  init)      init_script ;;
  abhishek)  require_clean_tree; fetch_origin; ensure_origin_main; ensure_p0_merged
             FILES=(); switch_to_branch "$BRANCH_ABHISHEK"; seed_abhishek
             project_info; list_seeded_files; guide_abhishek ;;
  harshlata) require_clean_tree; fetch_origin; ensure_origin_main; ensure_p0_merged
             FILES=(); switch_to_branch "$BRANCH_HARSHLATA"; seed_harshlata
             project_info; list_seeded_files; guide_harshlata ;;
  test)      shift; run_phase_tests "$@" ;;
  submit)    shift; submit_branch "${1:-}" ;;
  integrate) shift; integrate "${1:-}" ;;
  status)    show_status ;;
  menu)      run_menu ;;
  -h|--help|help)
    awk 'NR>1 && /^#/{sub(/^# ?/,""); print; next} NR>1{exit}' "$0"
    ;;
  *) die "Unknown command '$1'. Run: bash scripts/P1.sh --help" ;;
esac
