#!/usr/bin/env bash
# P0.sh - MessMate Phase 0: Foundation (continuous SWE workflow)
# Aligned with PDR 1.3, TDR 1.2, UI/UX Plan 1.2 & Master Blueprint 1.2
# (Mobile app for all mess/PG ops; minimal web ONLY for Admin, Discovery, Owner Billing & Legal).
#
# Usage:
#   bash scripts/P0.sh                               # Interactive dropdown menu
#   bash scripts/P0.sh init                          # One-time git/editor setup
#   bash scripts/P0.sh abhishek                      # Seed/switch backend, worker, DB & Docker
#   bash scripts/P0.sh harshlata                     # Seed/switch mobile, platform web, tokens & CI
#   bash scripts/P0.sh test [--skip-docker]          # Run phase quality & test gates
#   bash scripts/P0.sh submit ["type(scope): msg"]   # Gate, commit & push current branch to GitHub
#   bash scripts/P0.sh integrate [--push]            # Pull from GitHub, merge into p0, test & PR
#   bash scripts/P0.sh status                        # Branch sync, SEED_PENDING & dev tools check
set -euo pipefail

PHASE="P0"
PHASE_TAG="v0.1.0-p0"
BRANCH_MAIN="main"
BRANCH_ABHISHEK="p0_abhishek"
BRANCH_HARSHLATA="p0_harshlata"
BRANCH_INTEGRATION="p0"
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

require_repo() {
  git rev-parse --is-inside-work-tree >/dev/null 2>&1 || die "Run this inside your git repository."
  cd "$(git rev-parse --show-toplevel)"
}

require_origin() {
  git remote get-url origin >/dev/null 2>&1 || die "No 'origin' remote. Run: git remote add origin <url>"
}

require_clean_tree() {
  if [[ -n "$(git status --porcelain)" ]]; then
    die "You have uncommitted changes. Commit, stash, or choose Submit first."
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

====================== PROJECT (PDR 1.3 / TDR 1.2) ======================
MessMate: multi-tenant SaaS for mess, PG, and mess-cum-PG operators.
Clients : Mobile app (Android + iOS) -> ALL mess & PG operational work.
          Platform Web (minimal Next.js) -> ONLY Admin Control Panel, public
          read-only Discovery, Owner Subscription Checkout & Legal pages.
          (ZERO mess/PG operational screens on web.)
Stack   : Node.js 24 LTS | TypeScript 5 (strict) | pnpm workspaces monorepo
          Backend : NestJS (REST /api/v1) + Prisma + BullMQ + Pino + Zod
          Worker  : NestJS worker sharing API image (outbox + scheduled jobs)
          Web     : Next.js App Router (Admin / Discovery / Billing / Legal ONLY)
          Mobile  : React Native (Expo Router) + TanStack Query + Zustand + i18next
          Data    : PostgreSQL 17 + PostGIS + Valkey 8 | Docker Compose
P0 goal : Monorepo runs and tests offline in Docker; mobile & platform web
          shells verify GET /api/v1/health.

Shared contract (all clients and services must follow):
  GET /api/v1/health (no auth; API port 4000; Platform Web port 3000)
  200 {"data":{"status":"ok","database":"ok","cache":"ok"},"meta":{}}
  503 {"error":{"code":"SERVICE_UNAVAILABLE","message":"...","details":[],"request_id":"..."}}

Conventions:
  - snake_case : variables, functions, DB tables, API JSON keys
  - PascalCase : classes, types, React components
  - kebab-case : file names and URL paths
  - Money      : BIGINT paise (never floats); IDs: UUIDv7
  - Time       : TIMESTAMPTZ in UTC; business dates DATE in Asia/Kolkata
  - Compliance : no pooled member wallet; UPI/cash for real-world mess/rent;
                 web-only owner subscription purchase (NO buy button or checkout
                 link inside mobile apps; Apple IAP fallback noted); en + hi i18n
=========================================================================
EOF
}

# ---------------------------------------------------------------- one-time init
init_repo() {
  step "One-time repository setup (P0 init)"
  seed .gitignore <<'EOF'
# Environment and secrets
.env
.env.*
!.env.example
*.pem
*.key
*.keystore
*.jks
*.p8
*.p12
*.mobileprovision
google-services.json
GoogleService-Info.plist

# Node / pnpm / TypeScript
node_modules/
.pnpm-store/
dist/
build/
coverage/
*.tsbuildinfo

# Next.js (platform web) / Playwright
.next/
out/
playwright-report/
test-results/

# Expo / React Native / Maestro
.expo/
.expo-shared/
maestro-debug/

# Optional Python tooling
__pycache__/
.venv/
.pytest_cache/
.mypy_cache/
.ruff_cache/
.coverage

# OS / Editor
.DS_Store
Thumbs.db
EOF

  seed .gitattributes <<'EOF'
* text=auto eol=lf
*.sh text eol=lf
Makefile text eol=lf
*.ps1 text eol=crlf
*.png binary
*.jpg binary
*.jpeg binary
*.webp binary
*.ico binary
*.woff2 binary
EOF

  seed .editorconfig <<'EOF'
root = true

[*]
charset = utf-8
end_of_line = lf
insert_final_newline = true
trim_trailing_whitespace = true
indent_style = space
indent_size = 2

[Makefile]
indent_style = tab

[*.py]
indent_size = 4

[*.md]
trim_trailing_whitespace = false
EOF

  cat <<EOF

One-time setup complete. Next, commit and push on '$BRANCH_MAIN' (or run Submit):
  git checkout -B $BRANCH_MAIN
  git add .gitignore .gitattributes .editorconfig scripts/P0.sh
  git update-index --chmod=+x scripts/P0.sh
  git commit -m "chore(repo): initialize git settings and P0 workflow script"
  git push -u origin $BRANCH_MAIN
EOF
}

# ---------------------------------------------------------------- Abhishek slice
seed_abhishek() {
  step "Seeding Abhishek's P0 slice (monorepo, API, worker, DB & Docker)"
  seed pnpm-workspace.yaml <<'EOF'
# SEED_PENDING
# FILE PURPOSE: pnpm workspace definition for the MessMate monorepo.
# PROMPT FOR LLM IMPLEMENTATION:
# 1. Include packages: "apps/*", "packages/*". (api, worker, platform web, mobile, shared)
# DEBUGGING:
# pnpm ls -r --depth -1
# OFFLINE DOCKER TEST CASES:
# - pnpm install --frozen-lockfile resolves apps/api, apps/worker, apps/web, apps/mobile, packages/shared.
EOF

  seed package.json <<'EOF'
// SEED_PENDING
// FILE PURPOSE: Root monorepo scripts and pinned engines (Node.js 24 LTS, pnpm).
// PROMPT FOR LLM IMPLEMENTATION:
// 1. private: true, engines: { node: ">=24.0.0", pnpm: ">=10.0.0" }.
// 2. Scripts: lint, format, typecheck, test, test:e2e, db:generate, db:migrate, db:seed, verify.
// 3. Dev deps: typescript ^5, eslint, @typescript-eslint/parser, @typescript-eslint/eslint-plugin, prettier.
// DEBUGGING:
// pnpm run
// OFFLINE DOCKER TEST CASES:
// - "pnpm lint && pnpm typecheck" runs cleanly across workspaces.
EOF

  seed tsconfig.base.json <<'EOF'
// SEED_PENDING
// FILE PURPOSE: Shared strict TypeScript compiler defaults.
// PROMPT FOR LLM IMPLEMENTATION:
// 1. strict: true, noUncheckedIndexedAccess: true, exactOptionalPropertyTypes: true,
//    moduleResolution: "bundler" (or "nodenext" for api/worker), target: "ES2023", skipLibCheck: true.
// DEBUGGING:
// pnpm exec tsc --showConfig
// OFFLINE DOCKER TEST CASES:
// - All workspaces extend tsconfig.base.json without conflicting compiler flags.
EOF

  seed .env.example <<'EOF'
# SEED_PENDING
# FILE PURPOSE: Safe local environment variable names (matches TDR 1.0 Section 16).
# PROMPT FOR LLM IMPLEMENTATION:
# 1. NODE_ENV=development, APP_URL=http://localhost:3000, API_URL=http://localhost:4000,
#    API_PORT=4000, CORS_ORIGINS=http://localhost:3000.
# 2. DATABASE_URL=postgresql://messmate:change_me@localhost:5432/messmate
#    POSTGRES_USER, POSTGRES_PASSWORD, POSTGRES_DB, VALKEY_URL=redis://localhost:6379.
# 3. Placeholders for JWT_*, CSRF_SECRET, OTP_HMAC_SECRET, AWS_REGION=ap-south-1,
#    S3_BUCKET=messmate-local, OTP_PROVIDER=fake, EMAIL_PROVIDER=fake,
#    EXPO_PUBLIC_API_URL=http://localhost:4000/api/v1. No real secrets.
# DEBUGGING:
# docker compose config
# OFFLINE DOCKER TEST CASES:
# - "docker compose config" succeeds after copying .env.example to .env.
EOF

  seed packages/shared/package.json <<'EOF'
// SEED_PENDING
// FILE PURPOSE: Shared package (@messmate/shared) for types, money helpers, tokens and locales.
// PROMPT FOR LLM IMPLEMENTATION:
// 1. Name "@messmate/shared", version "0.1.0", exports subpaths: ./types/*, ./money/*, ./design-tokens/*, ./locales/*.
// 2. Deps: zod. Scripts: typecheck, lint.
// DEBUGGING:
// pnpm --filter @messmate/shared typecheck
// OFFLINE DOCKER TEST CASES:
// - Subpath imports resolve in api, worker, web and mobile without build loops.
EOF

  seed packages/shared/tsconfig.json <<'EOF'
// SEED_PENDING
// FILE PURPOSE: TypeScript config for @messmate/shared extending tsconfig.base.json.
// PROMPT FOR LLM IMPLEMENTATION:
// 1. Extends ../../tsconfig.base.json, noEmit: true, include src/**/*.
// OFFLINE DOCKER TEST CASES:
// - "pnpm --filter @messmate/shared typecheck" exits 0.
EOF

  seed packages/shared/src/types/health.ts <<'EOF'
/*
SEED_PENDING
FILE PURPOSE: Shared API envelope and health response types (TDR 1.0 Sections 5 & 12).
PROMPT FOR LLM IMPLEMENTATION:
1. Export HealthData { status: 'ok'; database: 'ok'; cache: 'ok' }.
2. Export ApiSuccess<T> { data: T; meta?: Record<string, unknown> }.
3. Export ApiError { error: { code: string; message: string; details: unknown[]; request_id: string } }.
4. Keep snake_case property names.
OFFLINE DOCKER TEST CASES:
- Compiled with strict TypeScript in api, worker, web and mobile.
*/
EOF

  seed packages/shared/src/money/paise.ts <<'EOF'
/*
SEED_PENDING
FILE PURPOSE: Integer paise money helpers and Indian formatting (TDR 1.0 Section 1).
PROMPT FOR LLM IMPLEMENTATION:
1. Export format_inr(paise: bigint): string using Indian grouping (e.g. 12500000n -> "₹1,25,000").
2. Export assert_non_negative_paise(paise: bigint): void. Never use floating point.
OFFLINE DOCKER TEST CASES:
- Unit test verifies 0n, 19900n, 12500000n and negative guard.
*/
EOF

  seed apps/api/package.json <<'EOF'
// SEED_PENDING
// FILE PURPOSE: NestJS API workspace manifest (@messmate/api).
// PROMPT FOR LLM IMPLEMENTATION:
// 1. Deps: @nestjs/common, @nestjs/core, @nestjs/platform-express, @prisma/client,
//    bullmq, ioredis, nestjs-pino, pino, pino-http, zod, reflect-metadata, rxjs.
// 2. Dev deps: @nestjs/cli, @nestjs/testing, prisma, jest, ts-jest, supertest,
//    @types/jest, @types/supertest, @types/node.
// 3. Scripts: build, start, start:dev, lint, typecheck, test, test:integration, db:generate, db:migrate.
// OFFLINE DOCKER TEST CASES:
// - "pnpm --filter @messmate/api test" runs in the test container without network.
EOF

  seed apps/api/tsconfig.json <<'EOF'
// SEED_PENDING
// FILE PURPOSE: TypeScript config for NestJS API extending tsconfig.base.json.
// PROMPT FOR LLM IMPLEMENTATION:
// 1. Enable experimentalDecorators and emitDecoratorMetadata for NestJS; outDir dist.
// OFFLINE DOCKER TEST CASES:
// - "pnpm --filter @messmate/api build" compiles cleanly.
EOF

  seed apps/api/prisma/schema.prisma <<'EOF'
// SEED_PENDING
// FILE PURPOSE: Prisma schema foundation for PostgreSQL 17 + PostGIS.
// PROMPT FOR LLM IMPLEMENTATION:
// 1. generator client (prisma-client-js); datasource postgresql reading env("DATABASE_URL").
// 2. P0 keeps schema minimal (extensions enabled via raw SQL migration 0001_enable_extensions).
// 3. Add previewFeatures if needed for PostGIS/extensions; keep naming snake_case.
// OFFLINE DOCKER TEST CASES:
// - "prisma validate" and "prisma generate" succeed.
EOF

  seed apps/api/prisma/migrations/0001_enable_extensions/migration.sql <<'EOF'
-- SEED_PENDING
-- FILE PURPOSE: Enable required PostgreSQL extensions (TDR 1.0 Section 4 & 14).
-- PROMPT FOR LLM IMPLEMENTATION:
-- 1. CREATE EXTENSION IF NOT EXISTS postgis;
-- 2. CREATE EXTENSION IF NOT EXISTS citext;
-- 3. Include btree_gist (needed later for stays overlapping-bed exclusion constraint in P4).
-- OFFLINE DOCKER TEST CASES:
-- - "prisma migrate deploy" succeeds on a clean postgis/postgis:17-3.5 database.
EOF

  seed apps/api/src/main.ts <<'EOF'
/*
SEED_PENDING
FILE PURPOSE: NestJS API entry point (port 4000, global prefix /api/v1).
PROMPT FOR LLM IMPLEMENTATION:
1. Boot AppModule with Pino structured logger (never log secrets, OTPs, tokens, or full phone).
2. Set global prefix "api/v1", enable strict CORS from CORS_ORIGINS, register global exception filter.
3. Enable graceful shutdown hooks for Prisma and Valkey.
4. Listen on API_PORT (default 4000) bound to 0.0.0.0.
OFFLINE DOCKER TEST CASES:
- Unknown route returns 404 in the TDR error envelope with request_id.
*/
EOF

  seed apps/api/src/app.module.ts <<'EOF'
/*
SEED_PENDING
FILE PURPOSE: Root NestJS module wiring Config, Logger, Database and HealthModule.
PROMPT FOR LLM IMPLEMENTATION:
1. Register RequestIdMiddleware for all routes.
2. Import HealthModule (and later domain modules from TDR Section 2).
OFFLINE DOCKER TEST CASES:
- Nest TestingModule compiles AppModule cleanly.
*/
EOF

  seed apps/api/src/config/env.schema.ts <<'EOF'
/*
SEED_PENDING
FILE PURPOSE: Zod-validated environment configuration (fail fast at startup).
PROMPT FOR LLM IMPLEMENTATION:
1. Validate NODE_ENV, API_PORT, DATABASE_URL, VALKEY_URL, CORS_ORIGINS.
2. Export load_env() using snake_case variable and function names. Never print secrets.
OFFLINE DOCKER TEST CASES:
- Missing DATABASE_URL throws a clear validation error.
*/
EOF

  seed apps/api/src/database/prisma.service.ts <<'EOF'
/*
SEED_PENDING
FILE PURPOSE: PrismaClient lifecycle wrapper + health check.
PROMPT FOR LLM IMPLEMENTATION:
1. Extend PrismaClient, connect on onModuleInit, disconnect on onModuleDestroy.
2. Export async check_database(): Promise<boolean> using SELECT 1 with a 2-second timeout.
OFFLINE DOCKER TEST CASES:
- Returns true against Compose postgres; returns false (no throw) on wrong host.
*/
EOF

  seed apps/api/src/database/valkey.service.ts <<'EOF'
/*
SEED_PENDING
FILE PURPOSE: Valkey (Redis-compatible) client wrapper + health check.
PROMPT FOR LLM IMPLEMENTATION:
1. Use ioredis reading VALKEY_URL; quit cleanly on onModuleDestroy.
2. Export async check_cache(): Promise<boolean> using PING with a 2-second timeout.
OFFLINE DOCKER TEST CASES:
- Returns true against Compose valkey; returns false (no throw) on wrong host.
*/
EOF

  seed apps/api/src/common/middleware/request-id.middleware.ts <<'EOF'
/*
SEED_PENDING
FILE PURPOSE: Attach X-Request-Id (UUIDv7/randomUUID) to every request and response.
PROMPT FOR LLM IMPLEMENTATION:
1. Reuse inbound X-Request-Id if safe ASCII, otherwise generate one.
2. Store on req.request_id and set response header X-Request-Id.
OFFLINE DOCKER TEST CASES:
- Response always includes X-Request-Id matching error envelope request_id.
*/
EOF

  seed apps/api/src/common/filters/http-exception.filter.ts <<'EOF'
/*
SEED_PENDING
FILE PURPOSE: Global exception filter emitting TDR 1.0 Section 12 error envelope.
PROMPT FOR LLM IMPLEMENTATION:
1. Output { error: { code, message, details, request_id } }.
2. Never expose stack traces or internal hosts to clients.
3. Map 400/401/403/404/409/422/429/500/503 to clear uppercase error codes.
OFFLINE DOCKER TEST CASES:
- 404 and 503 return the exact envelope keys.
*/
EOF

  seed apps/api/src/modules/health/health.module.ts <<'EOF'
/*
SEED_PENDING
FILE PURPOSE: NestJS module registering HealthController and HealthService.
*/
EOF

  seed apps/api/src/modules/health/health.service.ts <<'EOF'
/*
SEED_PENDING
FILE PURPOSE: Check database and cache readiness.
PROMPT FOR LLM IMPLEMENTATION:
1. Run check_database() and check_cache() in parallel.
2. Return { ok: boolean, database: boolean, cache: boolean }.
*/
EOF

  seed apps/api/src/modules/health/health.controller.ts <<'EOF'
/*
SEED_PENDING
FILE PURPOSE: Public GET /api/v1/health endpoint.
PROMPT FOR LLM IMPLEMENTATION:
1. Return 200 { data: { status: "ok", database: "ok", cache: "ok" }, meta: {} }.
2. If DB or cache is down, throw ServiceUnavailableException with code SERVICE_UNAVAILABLE (503).
3. No auth; do not expose versions, hosts or credentials.
OFFLINE DOCKER TEST CASES:
- 200 when both up; 503 when either check returns false.
*/
EOF

  seed apps/api/tests/health.spec.ts <<'EOF'
/*
SEED_PENDING
FILE PURPOSE: Jest + Supertest tests for the health contract and 404 error shape.
PROMPT FOR LLM IMPLEMENTATION:
1. Assert 200 body matches { data: { status: "ok", database: "ok", cache: "ok" }, meta: {} }.
2. Assert 503 for database down and for cache down with SERVICE_UNAVAILABLE + request_id.
3. Assert unknown route returns 404 in TDR error shape.
OFFLINE DOCKER TEST CASES:
- Passes with 100% line coverage on health.controller.ts and health.service.ts.
*/
EOF

  seed apps/api/tests/hurl/health.hurl <<'EOF'
# SEED_PENDING
# FILE PURPOSE: Smoke check against running API.
# PROMPT FOR LLM IMPLEMENTATION:
# 1. GET {{base_url}}/api/v1/health, expect HTTP 200, jsonpath "$.data.status" == "ok".
# DEBUGGING:
# hurl --verbose --variable base_url=http://localhost:4000 apps/api/tests/hurl/health.hurl
EOF

  seed apps/worker/package.json <<'EOF'
// SEED_PENDING
// FILE PURPOSE: Worker workspace manifest (@messmate/worker, shares API image).
// PROMPT FOR LLM IMPLEMENTATION:
// 1. Deps: bullmq, ioredis, pino, zod (and reuses API database/env modules or dist).
// 2. Scripts: build, start, lint, typecheck, test.
// OFFLINE DOCKER TEST CASES:
// - Worker connects to Valkey and shuts down cleanly on SIGTERM.
EOF

  seed apps/worker/tsconfig.json <<'EOF'
// SEED_PENDING
// FILE PURPOSE: TypeScript config for worker extending tsconfig.base.json.
EOF

  seed apps/worker/src/main.ts <<'EOF'
/*
SEED_PENDING
FILE PURPOSE: BullMQ background worker entry point (TDR 1.0 Section 2 & 11).
PROMPT FOR LLM IMPLEMENTATION:
1. Validate env, connect to Valkey, log structured "worker_started" via Pino.
2. Register placeholder heartbeat queue/processor and graceful SIGTERM/SIGINT shutdown.
OFFLINE DOCKER TEST CASES:
- Starts cleanly in Compose with Valkey running; exits 0 on SIGTERM.
*/
EOF

  seed infra/docker/api.Dockerfile <<'EOF'
# SEED_PENDING
# FILE PURPOSE: Multi-stage API + worker image (Node.js 24 LTS, pnpm, non-root).
# PROMPT FOR LLM IMPLEMENTATION:
# 1. Base node:24-slim with corepack enabled and pinned pnpm.
# 2. Targets: deps, build, runtime (non-root user, runs api on 4000; worker overrides CMD).
# 3. No secrets baked in; copy only required build artifacts.
# OFFLINE DOCKER TEST CASES:
# - Image builds; hadolint reports no errors.
EOF

  seed infra/docker/web.Dockerfile <<'EOF'
# SEED_PENDING
# FILE PURPOSE: Multi-stage Next.js platform web image (Admin/Discovery/Plans/Legal ONLY).
# PROMPT FOR LLM IMPLEMENTATION:
# 1. Node 24 slim, pnpm install --frozen-lockfile, Next.js standalone build, non-root runner on 3000.
# 2. Read API_URL at runtime (never bake environment URLs into build).
# OFFLINE DOCKER TEST CASES:
# - Builds cleanly; hadolint reports no errors.
EOF

  seed infra/docker/test.Dockerfile <<'EOF'
# SEED_PENDING
# FILE PURPOSE: Offline test runner image executing lint, typecheck, migrations & Jest tests.
# PROMPT FOR LLM IMPLEMENTATION:
# 1. Install all workspace dependencies during build (network allowed only at build time).
# 2. CMD runs prisma migrate deploy and unit/integration tests with no internet required.
EOF

  seed docker-compose.yml <<'EOF'
# SEED_PENDING
# FILE PURPOSE: Local dev stack (postgres+PostGIS, valkey, api, worker, platform web).
# PROMPT FOR LLM IMPLEMENTATION:
# 1. postgres (postgis/postgis:17-3.5), valkey (valkey/valkey:8), api (4000), worker (same image), web (3000).
# 2. Health checks; api waits for postgres + valkey and runs migrations before start.
# 3. Named volume for postgres; values read from .env.
# OFFLINE DOCKER TEST CASES:
# - "docker compose up -d --build" brings all services healthy; /api/v1/health returns 200.
EOF

  seed docker-compose.test.yml <<'EOF'
# SEED_PENDING
# FILE PURPOSE: Isolated offline test network (internal: true, zero internet).
# PROMPT FOR LLM IMPLEMENTATION:
# 1. postgres, valkey, tests (infra/docker/test.Dockerfile) on an internal: true network.
# 2. Throwaway credentials (no .env required); tests exits non-zero on failure.
# OFFLINE DOCKER TEST CASES:
# - "docker compose -f docker-compose.test.yml run --rm tests" exits 0.
EOF
}

guide_abhishek() {
  cat <<'EOF'

GUIDE (Abhishek — backend, worker, DB & Docker):
  1. Implement seeded files in order:
     pnpm-workspace.yaml -> package.json -> tsconfig.base.json -> .env.example
     -> packages/shared -> apps/api -> apps/worker -> infra/docker -> compose files.
  2. Delete every SEED_PENDING line once a file is implemented.
  3. Install & validate locally:
       corepack enable && pnpm install
       cp .env.example .env
       bash scripts/P0.sh test
  4. When tests pass, run:
       bash scripts/P0.sh submit "feat(api): complete P0 monorepo, api, worker and docker"
EOF
}

# ---------------------------------------------------------------- Harshlata slice
seed_harshlata() {
  step "Seeding Harshlata's P0 slice (mobile, platform web, shared tokens, locales & CI)"
  seed .prettierrc <<'EOF'
// SEED_PENDING
// FILE PURPOSE: Shared Prettier configuration across TS, TSX, JSON, MD and YAML.
// PROMPT FOR LLM IMPLEMENTATION:
// 1. singleQuote: true, trailingComma: "all", semi: true, tabWidth: 2, printWidth: 100, endOfLine: "lf".
EOF

  seed eslint.config.mjs <<'EOF'
// SEED_PENDING
// FILE PURPOSE: Flat ESLint config enforcing TDR 1.0 naming conventions.
// PROMPT FOR LLM IMPLEMENTATION:
// 1. Enforce @typescript-eslint/naming-convention: snake_case for variables/functions/params,
//    PascalCase for classes/types/interfaces/React components, UPPER_SNAKE_CASE for constants.
// 2. Ignore dist, .next, node_modules, .expo, coverage.
// 3. Fail on warnings (--max-warnings=0).
EOF

  seed .pre-commit-config.yaml <<'EOF'
# SEED_PENDING
# FILE PURPOSE: Continuous pre-commit quality and secret checks.
# PROMPT FOR LLM IMPLEMENTATION:
# 1. Pinned hooks: gitleaks, hadolint, actionlint, trailing-whitespace, end-of-file-fixer,
#    check-yaml, check-json, detect-private-key, commitizen (on commit-msg).
# 2. Keep ruff optional (only if Python files exist in repo).
# OFFLINE DOCKER TEST CASES:
# - A fake private key or AWS key in a staged file is blocked.
EOF

  seed .github/workflows/ci.yml <<'EOF'
# SEED_PENDING
# FILE PURPOSE: GitHub Actions CI for pushes to p0* branches and PRs to main.
# PROMPT FOR LLM IMPLEMENTATION:
# 1. Pin Node.js 24, pnpm, and action versions (SHA or major tag). permissions: contents: read.
# 2. Jobs: lint-and-typecheck, docker-tests (runs docker-compose.test.yml), security (gitleaks),
#    infra (hadolint + actionlint).
# 3. Skip a job cleanly if its directory does not exist yet on a feature branch.
# 4. Add a separate placeholder comment for Trivy vulnerability scan & staging deploy on main merge.
# OFFLINE DOCKER TEST CASES:
# - actionlint passes with zero errors.
EOF

  seed packages/shared/src/design-tokens/tokens.ts <<'EOF'
/*
SEED_PENDING
FILE PURPOSE: Shared light/dark design tokens for Mobile and Platform Web (UI/UX Plan 1.2 Section 7).
PROMPT FOR LLM IMPLEMENTATION:
1. Light / Dark:
   - primary:     #0F6B5C / #5FD0B8
   - secondary:   #B45309 / #F5B455
   - background:  #FAFAF7 / #121615
   - surface:     #FFFFFF / #1C2220
   - text:        #1C2321 / #EDF2F0
   - muted_text:  #55615D / #A7B4AF
   - success:     #1B6E34 / #6FD08C
   - warning:     #7A5800 / #EBC45A
   - attention:   #A84300 / #FF9B5C
   - error:       #B3261E / #FF8A80
   - info:        #1D5FA8 / #85BBF5
2. 4-point spacing grid; radius control=8, card=12; font sizes body=16, secondary=14,
   h2=20, h1=24, headcount=48; tabular figures for money; min touch target 48.
3. Export matching keys for light and dark (snake_case).
*/
EOF

  seed packages/shared/src/locales/en.json <<'EOF'
{
  "_seed_pending": "SEED_PENDING: Replace with English P0 strings (app name, health loading/ok/error, retry, admin & pricing shell labels)."
}
EOF

  seed packages/shared/src/locales/hi.json <<'EOF'
{
  "_seed_pending": "SEED_PENDING: Replace with Hindi P0 strings matching exact same keys as en.json (allow ~30% longer text in layouts)."
}
EOF

  seed apps/web/package.json <<'EOF'
// SEED_PENDING
// FILE PURPOSE: Minimal Next.js platform web app (@messmate/web).
// SCOPE: Platform Admin, Public Read-Only Discovery, Owner Subscription Checkout & Legal ONLY.
//        NO mess or PG operational screens (no owner/staff/member workspace on web).
// PROMPT FOR LLM IMPLEMENTATION:
// 1. Deps: next, react, react-dom, zod. Dev deps: typescript, @types/react, @types/node, @playwright/test.
// 2. Scripts: dev, build, start, lint, typecheck, test:e2e.
EOF

  seed apps/web/tsconfig.json <<'EOF'
// SEED_PENDING
// FILE PURPOSE: TypeScript config for platform web extending tsconfig.base.json.
EOF

  seed apps/web/next.config.ts <<'EOF'
/*
SEED_PENDING
FILE PURPOSE: Next.js config with standalone output for single Docker image across environments.
PROMPT FOR LLM IMPLEMENTATION:
1. output: "standalone", reactStrictMode: true. Do NOT bake environment API URLs at build time.
*/
EOF

  seed apps/web/src/app/layout.tsx <<'EOF'
/*
SEED_PENDING
FILE PURPOSE: Root platform web layout with Noto Sans + Noto Sans Devanagari and light/dark tokens.
*/
EOF

  seed apps/web/src/app/page.tsx <<'EOF'
/*
SEED_PENDING
FILE PURPOSE: Public MessMate landing shell (W01) displaying server-fetched API health status.
PROMPT FOR LLM IMPLEMENTATION:
1. Server component calling get_api_health() from src/lib/api-client.ts.
2. Links to /listings (read-only discovery), /pricing (owner plans), /admin (Admin Control Panel),
   and /privacy (legal). Clearly state mess/PG operations run in the Android/iOS app.
*/
EOF

  seed apps/web/src/app/listings/page.tsx <<'EOF'
/*
SEED_PENDING
FILE PURPOSE: Public read-only discovery listings shell (W02 — SSR for search engines).
*/
EOF

  seed apps/web/src/app/admin/page.tsx <<'EOF'
/*
SEED_PENDING
FILE PURPOSE: Platform Admin Control Panel shell (A02 — PDR Priority #1).
PROMPT FOR LLM IMPLEMENTATION:
1. Left sidebar shell: Businesses, Referrals, Reviews, Ads, Plans, Tickets, Audit log.
*/
EOF

  seed apps/web/src/app/pricing/page.tsx <<'EOF'
/*
SEED_PENDING
FILE PURPOSE: Owner subscription slab pricing shell (W04 — web-only digital billing per PDR 9.2).
PROMPT FOR LLM IMPLEMENTATION:
1. Slab table from PDR 5.13: Lite (<=25, ₹0, ads), Starter (<=30, ₹199),
   Growth (31-75, ₹399), Pro (76-150, ₹699), Large (151-300, ₹1,199), Custom (300+).
2. Note 15-day ad-free trial and prices exclude GST. No mess/PG dashboard on web.
*/
EOF

  seed apps/web/src/app/privacy/page.tsx <<'EOF'
/*
SEED_PENDING
FILE PURPOSE: Public privacy policy, terms & account-deletion URL placeholder (W07-W08).
*/
EOF

  seed apps/web/src/lib/api-client.ts <<'EOF'
/*
SEED_PENDING
FILE PURPOSE: Server-side API client reading API_URL at runtime (port 4000 default).
PROMPT FOR LLM IMPLEMENTATION:
1. Export async get_api_health() returning typed ok/error result with 3s timeout, never throwing.
*/
EOF

  seed apps/web/tests/e2e/health.spec.ts <<'EOF'
/*
SEED_PENDING
FILE PURPOSE: Playwright E2E smoke test for /, /listings, /admin, /pricing and /privacy shells.
*/
EOF

  seed apps/mobile/SEED_SETUP.md <<'EOF'
<!--
SEED_PENDING
FILE PURPOSE: Instructions to initialize Expo Router workspace (delete this file when complete).
PROMPT FOR LLM IMPLEMENTATION:
1. Create Expo Router app (Android + iOS) inside the pnpm workspace (NO separate package-lock.json!).
2. Route groups planned: (auth), (owner), (staff), (member), (seeker) — ALL mess & PG operations.
3. Use "npx expo install" for compatible versions: expo-router, i18next, react-i18next,
   expo-localization, @tanstack/react-query, zustand, jest-expo, @testing-library/react-native.
4. Scripts: start, android, ios, lint, typecheck, test.
5. Respect App Store / Play Store rules (PDR 1.3 Section 9.2): NO owner subscription buy button
   or checkout link inside the mobile app! (Plans are purchased on the platform web page.)
-->
EOF

  seed apps/mobile/app.config.ts <<'EOF'
/*
SEED_PENDING
FILE PURPOSE: Expo app config (Android 8+, iOS, scheme "messmate", minimal permissions).
*/
EOF

  seed apps/mobile/eas.json <<'EOF'
// SEED_PENDING
// FILE PURPOSE: EAS Build profiles (development, preview, production) for TestFlight & Play testing.
EOF

  seed apps/mobile/app/_layout.tsx <<'EOF'
/*
SEED_PENDING
FILE PURPOSE: Root Expo Router layout loading i18n, theme tokens, QueryClientProvider & SafeArea.
*/
EOF

  seed apps/mobile/app/index.tsx <<'EOF'
/*
SEED_PENDING
FILE PURPOSE: P0 screen showing MessMate title and live GET /api/v1/health status.
PROMPT FOR LLM IMPLEMENTATION:
1. States: loading, ok, error with Retry button (>= 48x48 touch target, accessibilityLabel).
2. All copy via i18next (en + hi).
*/
EOF

  seed apps/mobile/src/api/client.ts <<'EOF'
/*
SEED_PENDING
FILE PURPOSE: Mobile API client using EXPO_PUBLIC_API_URL.
PROMPT FOR LLM IMPLEMENTATION:
1. Defaults: http://10.0.2.2:4000/api/v1 on Android emulator, http://localhost:4000/api/v1 on iOS.
2. get_health(): 5s timeout, typed result matching @messmate/shared/types/health, never throws.
*/
EOF

  seed apps/mobile/src/i18n/index.ts <<'EOF'
/*
SEED_PENDING
FILE PURPOSE: i18next setup using @messmate/shared/locales/en.json and hi.json (fallback en).
*/
EOF

  seed apps/mobile/tests/health-screen.test.tsx <<'EOF'
/*
SEED_PENDING
FILE PURPOSE: Jest + React Native Testing Library tests for loading, ok, error, retry & en/hi key parity.
*/
EOF

  seed apps/mobile/tests/maestro/launch.yaml <<'EOF'
# SEED_PENDING
# FILE PURPOSE: Maestro device smoke test (emulator, outside Docker).
# PROMPT FOR LLM IMPLEMENTATION:
# 1. Launch app and assert MessMate title and health status are visible.
EOF
}

guide_harshlata() {
  cat <<'EOF'

GUIDE (Harshlata — mobile, platform web, shared tokens, locales & CI):
  1. Start with root tooling (.prettierrc, eslint.config.mjs, .pre-commit-config.yaml,
     .github/workflows/ci.yml), then packages/shared tokens & locales, then apps/web
     (STRICTLY Admin, read-only Discovery, Pricing & Legal — NO mess/PG screens!),
     then apps/mobile (ALL mess & PG work; see SEED_SETUP.md).
  2. Do NOT overwrite Makefile (already maintained at repo root).
  3. Delete every SEED_PENDING marker (and SEED_SETUP.md) once finished.
  4. Build against the shared health contract with a mock until p0 integration.
  5. Test & submit:
       bash scripts/P0.sh test
       bash scripts/P0.sh submit "feat(clients): complete P0 mobile, platform web, tokens and CI"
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

  # 1. Sensitive file gate
  if check_sensitive_files; then
    record_gate "Sensitive file check" pass
  else
    record_gate "Sensitive file check" fail
  fi

  # 2. SEED_PENDING gate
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

  # 3. Secret scan (gitleaks)
  if has_cmd gitleaks; then
    if gitleaks dir . --no-banner; then record_gate "gitleaks secret scan" pass; else record_gate "gitleaks secret scan" fail; fi
  else
    record_gate "gitleaks secret scan (gitleaks not installed)" skip
  fi

  # 4. Dockerfile lint (hadolint)
  if has_cmd hadolint && [[ -d infra/docker ]] && find infra/docker -name '*.Dockerfile' | grep -q .; then
    if find infra/docker -name '*.Dockerfile' -exec hadolint {} +; then
      record_gate "hadolint Dockerfile lint" pass
    else
      record_gate "hadolint Dockerfile lint" fail
    fi
  else
    record_gate "hadolint Dockerfile lint (skipped: tool or Dockerfiles missing)" skip
  fi

  # 5. GitHub Actions lint (actionlint)
  if has_cmd actionlint && [[ -d .github/workflows ]] && find .github/workflows -name '*.yml' -o -name '*.yaml' | grep -q .; then
    if actionlint; then record_gate "actionlint CI workflow lint" pass; else record_gate "actionlint CI workflow lint" fail; fi
  else
    record_gate "actionlint CI workflow lint (skipped: tool or workflows missing)" skip
  fi

  # 6. Pre-commit hooks (optional if config exists)
  if has_cmd pre-commit && [[ -f .pre-commit-config.yaml ]]; then
    if pre-commit run --all-files; then
      record_gate "pre-commit all-files checks" pass
    else
      record_gate "pre-commit all-files checks" fail
    fi
  else
    record_gate "pre-commit checks (skipped: tool or config missing)" skip
  fi

  # 7. JS/TS lint, format & typecheck (only when monorepo scaffolded)
  if [[ -f package.json ]] && has_cmd pnpm && [[ -d node_modules ]]; then
    if pnpm lint; then record_gate "pnpm lint" pass; else record_gate "pnpm lint" fail; fi
    if [[ -x node_modules/.bin/prettier ]]; then
      if pnpm prettier --check .; then record_gate "prettier format check" pass; else record_gate "prettier format check" fail; fi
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

  # 8. Compose validation + offline Docker test suite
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

  # 9. Vulnerability & IaC scan (optional trivy — fast targeted scans)
  if has_cmd trivy; then
    local trivy_ok=1
    local trivy_db_flag=""
    if [[ -f "${HOME}/.cache/trivy/db/trivy.db" ]]; then
      trivy_db_flag="--skip-db-update"
    fi
    if [[ -f pnpm-lock.yaml ]]; then
      if ! trivy fs --scanners vuln $trivy_db_flag --severity HIGH,CRITICAL --timeout 10m --exit-code 1 pnpm-lock.yaml; then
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

  # Refuse to submit sensitive files
  check_sensitive_files || die "Remove or gitignore sensitive files before submitting."

  # Warn / confirm on remaining SEED_PENDING markers
  if ! check_pending_markers; then
    if [[ -t 0 ]]; then
      read -rp "SEED_PENDING markers remain. Submit anyway as WIP? [y/N]: " wip_ok
      [[ "$wip_ok" =~ ^[Yy]$ ]] || die "Submission cancelled. Finish the files listed above first."
    else
      die "SEED_PENDING markers remain. Resolve them before non-interactive submit."
    fi
  fi

  # Run phase tests before pushing
  if ! run_phase_tests; then
    die "Quality/test gate failed. Fix the failures above before submitting."
  fi

  # Stage & commit if there are local changes
  if [[ -n "$(git status --porcelain)" ]]; then
    git add -A
    echo
    info "Staged changes:"
    git diff --cached --stat
    if [[ -z "$commit_msg" ]]; then
      if [[ -t 0 ]]; then
        local default_msg="feat(p0): update $current_branch"
        if [[ "$current_branch" == "$BRANCH_ABHISHEK" ]]; then default_msg="feat(api): complete P0 monorepo, api, worker and docker"; fi
        if [[ "$current_branch" == "$BRANCH_HARSHLATA" ]]; then default_msg="feat(clients): complete P0 mobile, platform web, tokens and CI"; fi
        read -rp "Commit message [$default_msg]: " input_msg
        commit_msg="${input_msg:-$default_msg}"
      else
        die "Provide a commit message: bash scripts/P0.sh submit \"type(scope): summary\""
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

  # Sync with remote branch before pushing if it already exists
  git fetch --prune origin
  if has_ref "refs/remotes/origin/$current_branch"; then
    info "Pulling latest updates from origin/$current_branch (rebase)..."
    git pull --rebase origin "$current_branch" || die "Rebase conflict. Resolve it, then run Submit again."
  fi

  info "Pushing '$current_branch' to origin/$current_branch..."
  git push -u origin "$current_branch"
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
      echo "  bash scripts/P0.sh integrate"
      exit 1
    fi
  done

  if ! check_pending_markers; then
    warn "Unfinished SEED_PENDING files remain above."
  fi

  project_info

  # Automatically run continuous integration test suite on merged branch
  if ! run_phase_tests; then
    warn "Integration tests reported failures. Fix them on '$BRANCH_INTEGRATION' before pushing/opening a PR."
    exit 1
  fi

  cat <<EOF

================ P0 INTEGRATION CHECKLIST ================
  [ ] API  GET /api/v1/health returns 200 (and 503 when postgres stopped)
  [ ] Web  /, /listings, /admin (Priority #1), /pricing and /privacy render on :3000
           (confirm ZERO mess/PG operational screens on web)
  [ ] App  shows "ok" on Android (and iOS via simulator/EAS), Retry on error
  [ ] App  NO owner subscription buy button or checkout link inside mobile app
  [ ] i18n switches between English and Hindi with matching keys
  [ ] Fake secret blocked by pre-commit / gitleaks
  [ ] Non-code P0: owner interviews, store accounts, Razorpay Route enquiry,
      WhatsApp Cloud API & MSG91 DLT registration initiated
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
            --title "feat(p0): integrate foundation (api, worker, mobile, platform web, ci)" \
            --body "Integrates \`$BRANCH_ABHISHEK\` and \`$BRANCH_HARSHLATA\` into \`$BRANCH_INTEGRATION\`. Verified offline via \`scripts/P0.sh\`."
        fi
      fi
    else
      echo "Open PR manually: $repo_url/compare/$BRANCH_MAIN...$BRANCH_INTEGRATION?expand=1"
    fi
  fi

  cat <<EOF

After PR review & green CI, merge to '$BRANCH_MAIN' and tag:
  git switch $BRANCH_MAIN && git pull --ff-only origin $BRANCH_MAIN
  git tag -a $PHASE_TAG -m "$PHASE: Foundation and validation"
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
  1) Abhishek     — Seed/switch backend, worker, DB & Docker ($BRANCH_ABHISHEK)
  2) Harshlata    — Seed/switch mobile, platform web, tokens & CI ($BRANCH_HARSHLATA)
  3) Test phase   — Run full quality, security & Docker tests
  4) Submit       — Run gates, commit & push current branch to GitHub
  5) Integration  — Pull GitHub branches, merge into $BRANCH_INTEGRATION, test & PR
  6) Status       — Branch sync, SEED_PENDING count & dev tools
  7) Init repo    — One-time .gitignore, .gitattributes & .editorconfig
  0) Exit
EOF
    read -rp "Choose 0-7: " choice
    case "$choice" in
      1)
        require_clean_tree; fetch_origin; ensure_origin_main
        FILES=(); switch_to_branch "$BRANCH_ABHISHEK"; seed_abhishek
        project_info; list_seeded_files; guide_abhishek
        ;;
      2)
        require_clean_tree; fetch_origin; ensure_origin_main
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
      7) init_repo || true ;;
      0|q|Q) echo "Bye!"; exit 0 ;;
      *) warn "Invalid choice: $choice" ;;
    esac
  done
}

require_repo

case "${1:-menu}" in
  init)      init_repo ;;
  abhishek)  require_clean_tree; fetch_origin; ensure_origin_main
             FILES=(); switch_to_branch "$BRANCH_ABHISHEK"; seed_abhishek
             project_info; list_seeded_files; guide_abhishek ;;
  harshlata) require_clean_tree; fetch_origin; ensure_origin_main
             FILES=(); switch_to_branch "$BRANCH_HARSHLATA"; seed_harshlata
             project_info; list_seeded_files; guide_harshlata ;;
  test)      shift; run_phase_tests "$@" ;;
  submit)    shift; submit_branch "${1:-}" ;;
  integrate) shift; integrate "${1:-}" ;;
  status)    show_status ;;
  menu)      run_menu ;;
  -h|--help|help)
    grep -E '^#( |$)' "$0" | sed 's/^# \{0,1\}//'
    ;;
  *) die "Unknown command '$1'. Run: bash scripts/P0.sh --help" ;;
esac
