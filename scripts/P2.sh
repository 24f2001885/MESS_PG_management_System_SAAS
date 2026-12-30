#!/usr/bin/env bash
# P2.sh - MessMate Phase 2: Mess operations, kitchen, delivery, push, tickets & notices
# Aligned with PDR 1.3, TDR 1.3, UI/UX Plan 1.2 & Master Blueprint 1.2
# (Mobile app for all mess/PG ops; minimal Next.js web ONLY for Platform Admin,
#  public read-only Discovery, Owner Subscription Checkout & Legal pages.)
#
# Usage:
#   bash scripts/P2.sh                               # Interactive menu
#   bash scripts/P2.sh init                          # One-time instructions to add P2.sh to main
#   bash scripts/P2.sh abhishek                      # Seed/switch backend API, Prisma, Worker & tests
#   bash scripts/P2.sh harshlata                     # Seed/switch mobile, platform web admin A09 & tests
#   bash scripts/P2.sh test [--skip-docker]          # Run phase quality, security & Docker gates
#   bash scripts/P2.sh fix                           # Auto-fix lint, Prettier, pre-commit, Prisma & shared build
#   bash scripts/P2.sh submit ["type(scope): msg"]   # Gate, commit & push current branch to GitHub
#   bash scripts/P2.sh integrate [--push]            # Pull from GitHub, merge into p2, test & PR
#   bash scripts/P2.sh status                        # Branch sync, SEED_PENDING & dev tools check
set -euo pipefail

PHASE="P2"
PHASE_TAG="v0.3.0-p2"
BRANCH_MAIN="main"
BRANCH_ABHISHEK="p2_abhishek"
BRANCH_HARSHLATA="p2_harshlata"
BRANCH_INTEGRATION="p2"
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

# ts_seed <path> <purpose> <prompt> <debug> <tests>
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

# sql_seed <path> <purpose> <prompt> <tests>
sql_seed() {
  seed "$1" <<EOF
/*
SEED_PENDING
FILE PURPOSE: $2
PROMPT FOR LLM IMPLEMENTATION:
$3
OFFLINE DOCKER TEST CASES:
$4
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
    die "You have uncommitted changes. Commit, stash, or choose Submit first (new script? run: bash scripts/P2.sh init)."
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

ensure_p1_merged() {
  local f
  for f in \
    apps/api/src/modules/auth/auth.service.ts \
    apps/api/src/modules/businesses/businesses.service.ts \
    apps/api/src/modules/members/members.service.ts \
    apps/api/prisma/migrations/0002_identity_and_business/migration.sql \
    apps/mobile/src/api/http.ts \
    apps/web/src/app/admin/businesses/page.tsx; do
    git cat-file -e "origin/$BRANCH_MAIN:$f" 2>/dev/null \
      || die "P1 is not merged into origin/$BRANCH_MAIN yet (missing $f)."
  done
  if git grep -q "SEED_PENDING" "origin/$BRANCH_MAIN" -- . ':!scripts' ':!plandoc'; then
    die "origin/$BRANCH_MAIN still has unfinished P1 files (SEED_PENDING)."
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
  local url
  url="$(git remote get-url origin)"
  url="${url%.git}"
  if [[ "$url" =~ ^git@([^:]+):(.+)$ ]]; then
    url="https://${BASH_REMATCH[1]}/${BASH_REMATCH[2]}"
  fi
  echo "$url"
}

init_script() {
  cat <<'EOF'
Run these commands ONCE on main after P1 is merged, then tell your partner:
  git switch main && git pull --ff-only origin main
  git add scripts/P2.sh
  git commit -m "chore(repo): upgrade P2 workflow script to TypeScript/NestJS/Expo stack"
  git push origin main
EOF
}

# ---------------------------------------------------------------- P2 contract
contract() {
  cat <<'EOF'

================ P2 CONTRACT (both follow) ================
Base /api/v1. Same envelope, auth, CSRF and roles as P1.  B = /businesses/{business_id}
GET|POST B/meal-plans                          {name, meal_types, monthly_price_paise, skip_credit_paise, min_skip_days, extra_price_paise}
POST     B/plan-subscriptions                  {membership_id, meal_plan_id, starts_on}
PUT      B/properties/{pid}/meal-cutoffs       {cutoffs: [{meal_type, cutoff_time, day_offset}]}
GET|PUT  B/properties/{pid}/menus              (?from&to | {menu_date, meal_type, items})
GET      /memberships/{mid}/meals?from&to      -> [{date, meal_type, items, skip_id, cutoff_at, closed, extra_price_paise, extra_orders}]
POST     /memberships/{mid}/meal-skips         {dates, meal_types} -> {accepted, rejected: [{date, meal_type, code}]}
DELETE   /memberships/{mid}/meal-skips/{id}
POST     /memberships/{mid}/extra-orders       {meal_date, meal_type, quantity}
DELETE   /memberships/{mid}/extra-orders/{id}
POST     B/meal-closures                       {property_id, closed_on, meal_type, reason?}
GET      B/kitchen-counts?property_id&date&meal_type -> {regular, skipped, extra, total}
GET      B/deliveries?property_id&date&meal_type
PATCH    B/deliveries/{id}                     {delivered: true}
POST     /users/me/device-tokens               {token, platform}
POST|GET /tickets                              {business_id?, category, subject, body}
POST     /tickets/{id}/messages                {body, s3_key?}
PATCH    /tickets/{id}                         {status}
GET|POST B/notices                             {property_id, title, body}

Rules:
- meal_type: breakfast | lunch | dinner. Dates in Asia/Kolkata. Money in paise (BigInt / integer).
- cutoff_at = (meal_date + day_offset days) at cutoff_time IST; skip/cancel allowed only if now < cutoff_at.
- total = regular - skipped + extra (0 if closed).
- Ticket statuses: open -> acknowledged -> resolved -> closed; creator may reopen resolved.
- Error codes: CUTOFF_PASSED, MEAL_CLOSED, ALREADY_SKIPPED.
- Push data payload: {"screen": "ticket" | "menu" | "notice", "id": "..."}.
- Platform Admin A09 support tickets live ONLY on apps/web (/admin/tickets), NEVER in apps/mobile.
===========================================================
EOF
}

project_info() {
  cat <<'EOF'

Shared repo files:
  - PDR: plandoc/project-definition-reportmessmate.md (v1.3)
  - TDR: plandoc/technical-design-report-mess.md (v1.3)
  - UI/UX: plandoc/ui-ux-design-plan-messmate.md (v1.2)
  - Blueprint: plandoc/master-project-blueprint-messmate.md (v1.2)
  - Dev Tools Guide: plandoc/dev-tools-guide.md
EOF
}

list_seeded_files() {
  echo
  echo "SEEDED / CHECKED FILES:"
  printf '  - %s\n' "${FILES[@]}"
}

# ---------------------------------------------------------------- Abhishek (Backend + Worker)
seed_abhishek() {
  local api="apps/api/src" m="apps/api/src/modules" w="apps/worker/src" sh="packages/shared/src"

  ts_seed "$sh/schemas/p2.ts" "Shared Zod schemas for P2 meals, tickets, notices & push." \
"1. Define meal_type_schema, meal_plan_create_schema, meal_cutoff_put_schema, menu_put_schema,
   meal_skip_create_schema, extra_order_create_schema, meal_closure_create_schema,
   delivery_patch_schema, device_token_schema, ticket_create_schema, ticket_patch_schema, notice_create_schema.
2. Enforce non-negative integer paise, Asia/Kolkata YYYY-MM-DD dates, day_offset in [-2, 0],
   and ticket categories: food | hygiene | room | utility | billing | safety | other." \
"console.log('[DEBUG] p2 schema parse', parsed.success)" \
"- Invalid meal_type, negative paise, or bad cutoff_time rejected."

  ts_seed "packages/shared/tests/p2-schemas.test.cjs" "Unit tests for P2 shared schemas." \
"1. Test valid/invalid meal plans, cutoffs, skips, extra orders, tickets and device tokens." \
"console.log('[DEBUG] p2 shared tests')" \
"- Runs via node --test packages/shared/tests/*.test.cjs."

  sql_seed "apps/api/prisma/migrations/0003_meals_tickets_outbox/migration.sql" \
"PostgreSQL migration for P2 tables with forced RLS." \
"1. Add tables: meal_plans (with extra_price_paise), plan_subscriptions, meal_cutoffs, menus,
   meal_skips, meal_closures, extra_orders, deliveries, tickets, ticket_messages, notices,
   notifications, device_tokens, outbox_events.
2. Every tenant table has business_id UUID NOT NULL with ENABLE + FORCE ROW LEVEL SECURITY
   (tickets may have business_id NULL for platform support; policy allows platform admin or matching tenant).
3. Unique indexes: meal_skips(membership_id, meal_date, meal_type),
   deliveries(membership_id, meal_date, meal_type),
   meal_closures(property_id, closed_on, meal_type), notifications(dedupe_key)." \
"- Migration applies cleanly on 0002; duplicate constraints reject duplicates; tenant B cannot read tenant A."

  ts_seed "$m/meals/meals.module.ts" "NestJS module for meal plans, skips, extras, menus & kitchen." \
"1. Wire MealsController, MealsService and KitchenService with PrismaService and AuditService." \
"console.log('[DEBUG] MealsModule loaded')" \
"- Module compiles and injects cleanly."

  ts_seed "$m/meals/meals.controller.ts" "Meal plan, subscription, cutoff, menu, skip, extra & closure routes." \
"1. Expose all P2 meal endpoints under /businesses/:business_id and /memberships/:membership_id.
2. Members act only on their own membership; owner or staff with menu:write manage plans/menus/cutoffs/closures." \
"console.log('[DEBUG] meals route', req.path)" \
"- Permission matrix enforced per route (403 for unauthorized staff/member)."

  ts_seed "$m/meals/meals.service.ts" "Meal cutoff, skip, extra order and menu business rules." \
"1. Inject ClockService/clock provider for deterministic tests. Default cutoff when unconfigured: 00:00 IST of meal_date.
2. Skipping twice is idempotent; cancelling obeys cutoff; cancelled skip can be re-created.
3. Snapshot monthly_price_paise, skip_credit_paise, min_skip_days and extra_price_paise onto subscription/order.
4. Write skip/closure and outbox_event row in one Prisma transaction." \
"console.log('[DEBUG] cutoff_at=', cutoff_at, 'now=', now)" \
"- 1s before, exactly at, and 1s after cutoff; day_offset -1; month boundary; CUTOFF_PASSED / MEAL_CLOSED / ALREADY_SKIPPED."

  ts_seed "$m/meals/kitchen.service.ts" "Kitchen counts and idempotent delivery generation." \
"1. Compute {regular, skipped, extra, total} for active/on_notice members whose plan covers meal_type (0 if closed).
2. ensure_deliveries(): idempotently create delivery rows for counted members with delivery_address.
3. Enforce kitchen:read / delivery:write; never expose money fields to staff." \
"console.log('[DEBUG] kitchen regular=', regular, 'skipped=', skipped, 'extra=', extra)" \
"- Closure yields 0; skipped member excluded; repeat ensure_deliveries adds 0 duplicate rows."

  ts_seed "$m/tickets/tickets.module.ts" "NestJS module for support tickets and messages." \
"1. Wire TicketsController and TicketsService." \
"console.log('[DEBUG] TicketsModule loaded')" \
"- Module loads cleanly."

  ts_seed "$m/tickets/tickets.controller.ts" "Ticket CRUD, messages and status transition routes." \
"1. Implement POST/GET /tickets, POST /tickets/:id/messages, PATCH /tickets/:id.
2. Categories: food, hygiene, room, utility, billing, safety, other (safety flagged urgent).
3. Enforce creator/business/platform-admin visibility and status transitions (409 on illegal transition, 404 for outsider)." \
"console.log('[DEBUG] ticket', ticket.id, ticket.status)" \
"- Illegal transition returns 409; outsider returns 404; creator can reopen resolved ticket."

  ts_seed "$m/tickets/tickets.service.ts" "Ticket business rules and outbox notifications." \
"1. Validate transitions: open -> acknowledged -> resolved -> closed, plus resolved -> open by creator.
2. Emit outbox_events on new ticket, reply and status change; validate attachment s3_key ownership." \
"console.log('[DEBUG] ticket transition', from, '->', to)" \
"- Full lifecycle open -> acknowledged -> resolved -> open -> closed."

  ts_seed "$m/notices/notices.module.ts" "NestJS module for notices and device push tokens." \
"1. Wire NoticesController and NoticesService." \
"console.log('[DEBUG] NoticesModule loaded')" \
"- Module loads cleanly."

  ts_seed "$m/notices/notices.controller.ts" "Property notices and user device-token registration routes." \
"1. GET/POST /businesses/:business_id/notices (owner/permitted staff post; property members read).
2. POST /users/me/device-tokens upserts by token; remove token on sign-out." \
"console.log('[DEBUG] notice', notice.id)" \
"- Cross-property member sees no notices; device token upserts cleanly."

  ts_seed "$m/notices/notices.service.ts" "Notice creation with transactional outbox event." \
"1. Persist notice + outbox_event in one transaction targeting active members of property_id." \
"console.log('[DEBUG] notice targets', count)" \
"- Outbox row created atomically."

  ts_seed "$api/common/providers/push.provider.ts" "Push notification provider (Fake + Expo Push API)." \
"1. Define PushProvider interface with FakePushProvider (test/dev) and ExpoPushProvider (production).
2. Delete device tokens reported as DeviceNotRegistered. Refuse fake provider when NODE_ENV=production." \
"console.log('[DEBUG] push tickets', tickets.length)" \
"- DeviceNotRegistered deletes dead token; production refuses fake provider."

  ts_seed "$w/processors/outbox.processor.ts" "BullMQ/polling outbox publisher with SKIP LOCKED." \
"1. Claim pending outbox_events with SELECT ... FOR UPDATE SKIP LOCKED.
2. Create notifications with dedupe_key; dispatch via PushProvider; retry up to 5 times with exponential backoff." \
"console.log('[DEBUG] outbox event', event.event_type)" \
"- Concurrent workers deliver once; provider failure retries and marks failed after 5 attempts."

  ts_seed "$w/schedules/p2-jobs.ts" "Scheduled IST jobs for meal cutoffs and ticket auto-close." \
"1. meal_cutoff_job (every 5 min): ensure_deliveries and notify owner/staff once per meal.
2. ticket_autoclose_job (daily 02:00 IST): close resolved tickets inactive for 7 days." \
"console.log('[DEBUG] job', name)" \
"- Idempotent when run twice."

  local spec
  for spec in meals kitchen tickets notices worker-outbox; do
    ts_seed "apps/api/tests/${spec}.spec.ts" "Offline Docker integration tests for $spec." \
"1. Cover all P2 contract and edge cases against real PostgreSQL, Valkey, FakePushProvider and injected clock." \
"console.log('[DEBUG] spec', '${spec}')" \
"- Passes offline inside docker-compose.test.yml."
  done

  seed "apps/api/tests/hurl/p2-smoke.hurl" <<'EOF'
# SEED_PENDING
# FILE PURPOSE: Hurl API smoke tests for P2 meals, skips, kitchen counts, tickets and notices.
# PROMPT FOR LLM IMPLEMENTATION:
#   1. Verify meal-plan creation, menu put, skip before cutoff, kitchen count, ticket lifecycle and notice post.
#   2. Run against live stack via: hurl --test --variable base_url=http://localhost:4000 apps/api/tests/hurl/p2-smoke.hurl
EOF
}

guide_abhishek() {
  cat <<'EOF'

ALSO UPDATE (Abhishek):
  - apps/api/prisma/schema.prisma (add P2 models)
  - apps/api/src/app.module.ts, apps/api/src/config/env.schema.ts (PUSH_PROVIDER)
  - apps/api/src/common/providers/storage.provider.ts (allow JPG/PNG for ticket attachments)
  - apps/api/src/modules/auth/auth.service.ts (remove user device token on sign-out)
  - apps/worker/package.json & apps/worker/src/main.ts (register P2 outbox processor & IST schedules)
  - .env.example (PUSH_PROVIDER=fake)

RECOMMENDED ORDER:
  shared p2 schemas -> Prisma schema + 0003 migration -> meals -> kitchen ->
  tickets & notices -> push provider -> worker outbox & jobs -> tests & hurl smoke.

TOOLS:
  - Auto-fix lint/format/types: make check-fix
  - Start local stack + seed:   docker compose --profile web up -d --build
  - Hurl API smoke test:        hurl --test apps/api/tests/hurl/p2-smoke.hurl

NEXT:
  1) Implement the SEED_PENDING files above on branch p2_abhishek
  2) Run: bash scripts/P2.sh test
  3) Push: bash scripts/P2.sh submit "feat(api): add P2 meals, kitchen, tickets, notices and worker"
EOF
}

# ---------------------------------------------------------------- Harshlata (Mobile + Platform Web Admin A09)
seed_screen() {
  ts_seed "apps/mobile/$1" "$2" "$3
- All copy via i18n (en, hi); loading, empty, error and offline states; minimum 48x48dp touch targets." \
"console.log('[DEBUG] mobile screen', '$1')" "$4"
}

seed_harshlata() {
  local s="apps/mobile/src"

  ts_seed "$s/api/meals.ts" "Typed mobile API client for P2 meal, kitchen & delivery routes." \
"1. Typed functions for meal-plans, plan-subscriptions, meal-cutoffs, menus, member meals,
   meal-skips, extra-orders, meal-closures, kitchen-counts and deliveries." \
"console.log('[DEBUG] meals api', path)" \
"- Matches P2 contract paths, methods and envelopes."

  ts_seed "$s/api/support.ts" "Typed mobile API client for tickets, notices & device tokens." \
"1. Typed functions for tickets, messages, status updates, notices and device-tokens." \
"console.log('[DEBUG] support api', path)" \
"- Matches P2 contract paths, methods and envelopes."

  ts_seed "$s/offline/delivery-queue.ts" "Offline delivery tick queue backed by expo-sqlite." \
"1. Cache delivery list and kitchen counts in expo-sqlite with last_updated timestamp.
2. Queue ONLY delivery ticks; flush sequentially on reconnect; retain failed ticks; clear on sign-out.
3. Never queue meal skips or extra orders offline." \
"console.log('[DEBUG] delivery queue', count)" \
"- Offline tick syncs once after reconnect."

  ts_seed "$s/features/push.ts" "Expo push permission, token registration & deep-link routing." \
"1. Show rationale before requesting notification permission, register token via POST /users/me/device-tokens.
2. Route notification taps by data.screen ('ticket' | 'menu' | 'notice') and data.id." \
"console.log('[DEBUG] push permission', status) // never log raw token" \
"- Denied permission degrades gracefully without crashing."

  seed_screen "app/(member)/home.tsx" "M01 member home: today's menu, next cutoff & notices." \
    "1. Show next meal with countdown to cutoff_at and quick Skip button." "- Skip disabled after cutoff."
  seed_screen "app/(member)/meals.tsx" "M02 member meal calendar with skip/undo." \
    "1. Skip or undo per meal; update state only after server confirms; display rejected dates/codes." "- CUTOFF_PASSED shows clear message."
  seed_screen "app/(member)/extra-order.tsx" "M03 extra meal order screen." \
    "1. Quantity picker, rupee total from paise, place and cancel order." "- Rupee total matches paise math."
  seed_screen "app/(member)/tickets/index.tsx" "M10 member ticket list." \
    "1. List member tickets with status badges and urgent indicator." "- Empty state renders cleanly."
  seed_screen "app/(member)/tickets/new.tsx" "M11 create support ticket." \
    "1. Category picker, subject, body, optional JPG/PNG photo upload." "- Required fields enforced."
  seed_screen "app/tickets/[id].tsx" "M12 / O25 shared ticket conversation thread." \
    "1. Render message thread and role/status-appropriate actions (acknowledge/resolve/reopen/close)." "- Creator can reopen resolved ticket."
  seed_screen "app/(member)/notices.tsx" "M21 property notices feed." \
    "1. List property notices newest first." "- Empty state renders cleanly."

  seed_screen "app/(owner)/home.tsx" "O02 owner today dashboard." \
    "1. Large meal headcount, pending join requests, open tickets (no billing money until P3)." "- Counts match API."
  seed_screen "app/(owner)/kitchen.tsx" "O03 kitchen count screen." \
    "1. Meal & date picker; regular, skipped, extra and cook-for total; offline cache banner." "- Shows last updated timestamp offline."
  seed_screen "app/(owner)/delivery.tsx" "O04 delivery checklist screen." \
    "1. Member name, address, box count, delivered tick; 'waiting to sync' badge when queued." "- Offline tick queues and syncs."
  seed_screen "app/(owner)/menu.tsx" "O05 weekly menu editor." \
    "1. 7-day menu view, edit items, copy previous day." "- Save updates week."
  seed_screen "app/(owner)/meal-plans.tsx" "O06 meal plans & member subscription assignment." \
    "1. Input prices in rupees, convert exactly to paise on submit." "- Rupee to paise conversion exact."
  seed_screen "app/(owner)/cutoffs.tsx" "O07 meal cutoffs & meal closures." \
    "1. Cutoff time per meal with same/previous day toggle; close meal with confirmation modal." "- Previous day saves day_offset=-1."
  seed_screen "app/(owner)/tickets.tsx" "O24 owner ticket inbox." \
    "1. Pin urgent safety tickets first; filter by status." "- Safety ticket pinned."
  seed_screen "app/(owner)/notices.tsx" "O26 post property notice." \
    "1. Property selector, title and body." "- Empty title blocked."
  seed_screen "app/(staff)/index.tsx" "Staff home screen." \
    "1. Show kitchen/delivery links strictly based on granted permissions, reusing owner screens." "- Missing permission hides link."

  ts_seed "apps/web/src/app/admin/tickets/page.tsx" "A09 Platform Admin support tickets console (Web ONLY)." \
"1. Protected automatically by /admin AdminAuthGate layout.
2. List platform-level tickets (business_id = null), filter by status, reply and update status." \
"console.log('[DEBUG] admin tickets', count)" \
"- Unauthenticated users see Admin Sign-in gate; admin can reply and resolve."

  ts_seed "apps/mobile/tests/meals.test.tsx" "Mobile unit tests for P2 meals, cutoffs & paise conversion." \
    "1. Test skip, CUTOFF_PASSED error, extra order total and rupee-to-paise conversion." "screen.debug()" "- Passes offline."
  ts_seed "apps/mobile/tests/delivery.test.tsx" "Mobile unit tests for offline delivery queue & ticket actions." \
    "1. Test offline delivery queue sync once and role-based ticket actions." "screen.debug()" "- Passes offline."
  ts_seed "apps/web/tests/e2e/admin-tickets.spec.ts" "Playwright E2E test for A09 Platform Admin tickets." \
    "1. Verify /admin/tickets requires admin auth and supports filtering/replying/resolving." "console.log('e2e')" "- Passes with mocked API."
}

guide_harshlata() {
  cat <<'EOF'

ALSO UPDATE (Harshlata):
  - apps/mobile/package.json (expo-sqlite, expo-notifications, expo-device, expo-image-picker, @react-native-community/netinfo)
  - apps/mobile/app.config.ts (notification plugin config), apps/mobile/app/_layout.tsx (role tabs & push handler)
  - apps/web/src/app/admin/page.tsx (link Tickets nav item to /admin/tickets)
  - packages/shared/src/locales/en.json & hi.json (add P2 copy keys)

NEXT:
  1) Implement the SEED_PENDING files above on branch p2_harshlata
  2) Run: bash scripts/P2.sh test
  3) Push: bash scripts/P2.sh submit "feat(clients): add P2 meals, delivery queue, push, tickets and admin A09"
EOF
}

# ---------------------------------------------------------------- quality gates
check_tooling() {
  step "Development tools & SWE integration status"
  local tool status_note
  for tool in git gh node pnpm docker pre-commit gitleaks hadolint actionlint trivy hurl k6 maestro; do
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
    if pnpm eslint . --max-warnings=0; then record_gate "pnpm eslint (all workspaces)" pass; else record_gate "pnpm eslint (all workspaces)" fail; fi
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
    if [[ -d apps/mobile ]] && ! git grep --untracked -q "SEED_PENDING" -- apps/mobile 2>/dev/null; then
      if pnpm --filter @messmate/mobile test; then
        record_gate "Mobile unit tests (@messmate/mobile)" pass
      else
        record_gate "Mobile unit tests (@messmate/mobile)" fail
      fi
    else
      record_gate "Mobile unit tests (skipped: SEED_PENDING markers remain in apps/mobile)" skip
    fi
  else
    record_gate "pnpm lint / prettier / typecheck (skipped: package.json or node_modules missing)" skip
  fi

  if [[ "$skip_docker" -eq 0 ]] && has_cmd docker; then
    if ! docker info >/dev/null 2>&1; then
      mkdir -p /tmp/docker-clean
      printf '{}\n' > /tmp/docker-clean/config.json
      export DOCKER_CONFIG=/tmp/docker-clean
    fi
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
    docker compose -p messmate-test -f docker-compose.test.yml down -v >/dev/null 2>&1 || true
    docker compose -p messmate-test -f docker-compose.test.yml build || docker_rc=$?
    if [[ "$docker_rc" -eq 0 ]]; then
      docker compose -p messmate-test -f docker-compose.test.yml run --rm tests || docker_rc=$?
    fi
    docker compose -p messmate-test -f docker-compose.test.yml down -v >/dev/null 2>&1 || true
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
        local default_msg="feat(p2): update $current_branch"
        if [[ "$current_branch" == "$BRANCH_ABHISHEK" ]]; then default_msg="feat(api): add P2 meals, kitchen, tickets, notices and worker"; fi
        if [[ "$current_branch" == "$BRANCH_HARSHLATA" ]]; then default_msg="feat(clients): add P2 meals, delivery queue, push, tickets and admin A09"; fi
        read -rp "Commit message [$default_msg]: " input_msg
        commit_msg="${input_msg:-$default_msg}"
      else
        die "Provide a commit message: bash scripts/P2.sh submit \"type(scope): summary\""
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
  ensure_p1_merged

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
      echo "  bash scripts/P2.sh integrate"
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

================ P2 INTEGRATION CHECKLIST ================
  [ ] Owner creates meal plan, menu, cutoff; member is subscribed
  [ ] Skip before cutoff lowers kitchen count; after cutoff returns CUTOFF_PASSED
  [ ] Extra order raises kitchen count; closed meal returns 0
  [ ] Offline delivery tick queues in flight mode and syncs once on reconnect
  [ ] Ticket: create, reply, resolve, reopen; push opens right screen
  [ ] Platform Admin A09 (/admin/tickets on web) lists & resolves support tickets
  [ ] Stop worker, post notice, start worker: push notification arrives once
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
            --title "feat(p2): integrate mess operations, kitchen, push, tickets and notices" \
            --body "Integrates \`$BRANCH_ABHISHEK\` and \`$BRANCH_HARSHLATA\` into \`$BRANCH_INTEGRATION\`. Verified offline via \`scripts/P2.sh\`."
        fi
      fi
    else
      echo "Open PR manually: $repo_url/compare/$BRANCH_MAIN...$BRANCH_INTEGRATION?expand=1"
    fi
  fi

  cat <<EOF

After PR review & green CI, merge to '$BRANCH_MAIN' and tag:
  git switch $BRANCH_MAIN && git pull --ff-only origin $BRANCH_MAIN
  git tag -a $PHASE_TAG -m "$PHASE: Mess operations, push, tickets and notices"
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

# ---------------------------------------------------------------- auto-fix dev tools
fix_dev_tools() {
  step "Running dev tools auto-fix (pre-commit, ESLint, Prettier, Prisma, shared build)"

  if has_cmd pre-commit && [[ -f .pre-commit-config.yaml ]]; then
    info "Running pre-commit auto-fixers..."
    pre-commit run --all-files || true
  fi

  if [[ -f package.json ]] && has_cmd pnpm && [[ -d node_modules ]]; then
    info "Auto-fixing ESLint & Prettier..."
    pnpm eslint . --fix || true
    pnpm prettier --write .

    info "Regenerating Prisma client & building @messmate/shared..."
    pnpm --filter @messmate/api db:generate
    pnpm --filter @messmate/shared build

    info "Re-checking ESLint, Prettier & TypeScript..."
    pnpm eslint . --max-warnings=0
    pnpm prettier --check .
    pnpm typecheck
    ok "All dev tool checks and auto-fixes passed."
  else
    warn "Skipping pnpm auto-fixes: package.json or node_modules missing (run: pnpm install)."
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
  1) Abhishek     — Seed/switch backend API, Prisma, Worker & tests ($BRANCH_ABHISHEK)
  2) Harshlata    — Seed/switch mobile, platform web A09 & tests ($BRANCH_HARSHLATA)
  3) Test phase   — Run full quality, security & Docker tests
  4) Submit       — Run gates, commit & push current branch to GitHub
  5) Integration  — Pull GitHub branches, merge into $BRANCH_INTEGRATION, test & PR
  6) Status       — Branch sync, SEED_PENDING count & dev tools
  7) Init info    — One-time command to add P2.sh to $BRANCH_MAIN
  8) Fix          — Auto-fix lint, Prettier, pre-commit, Prisma & shared build
  0) Exit
EOF
    read -rp "Choose 0-8: " choice
    case "$choice" in
      1)
        require_clean_tree; fetch_origin; ensure_origin_main; ensure_p1_merged
        FILES=(); switch_to_branch "$BRANCH_ABHISHEK"; seed_abhishek
        project_info; list_seeded_files; guide_abhishek
        ;;
      2)
        require_clean_tree; fetch_origin; ensure_origin_main; ensure_p1_merged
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
      8) fix_dev_tools || true ;;
      0|q|Q) echo "Bye!"; exit 0 ;;
      *) warn "Invalid choice: $choice" ;;
    esac
  done
}

require_repo

case "${1:-menu}" in
  init)      init_script ;;
  abhishek)  require_clean_tree; fetch_origin; ensure_origin_main; ensure_p1_merged
             FILES=(); switch_to_branch "$BRANCH_ABHISHEK"; seed_abhishek
             project_info; list_seeded_files; guide_abhishek ;;
  harshlata) require_clean_tree; fetch_origin; ensure_origin_main; ensure_p1_merged
             FILES=(); switch_to_branch "$BRANCH_HARSHLATA"; seed_harshlata
             project_info; list_seeded_files; guide_harshlata ;;
  test)      shift; run_phase_tests "$@" ;;
  fix)       fix_dev_tools ;;
  submit)    shift; submit_branch "${1:-}" ;;
  integrate) shift; integrate "${1:-}" ;;
  status)    show_status ;;
  menu)      run_menu ;;
  -h|--help|help)
    awk 'NR>1 && /^#/{sub(/^# ?/,""); print; next} NR>1{exit}' "$0"
    ;;
  *) die "Unknown command '$1'. Run: bash scripts/P2.sh --help" ;;
esac
