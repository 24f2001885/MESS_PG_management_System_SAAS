#!/usr/bin/env bash
# P2.sh - MessMate, Phase 2: mess operations
# Usage:  bash scripts/P2.sh init   (run ONCE by one person)
#         bash scripts/P2.sh        (menu: Abhishek / Harshlata / Integration)
set -euo pipefail

FILES=()
die() { echo "ERROR: $*" >&2; exit 1; }

git rev-parse --is-inside-work-tree >/dev/null 2>&1 || die "Run this inside your git repository."
cd "$(git rev-parse --show-toplevel)"

if [[ "${1:-}" == "init" ]]; then
  cat <<'EOF'
After P1 is merged, run these ONCE, then tell your partner:
  git checkout main && git pull
  git add scripts/P2.sh
  git commit -m "chore(repo): add P2 seed script"
  git push origin main
EOF
  exit 0
fi

git remote get-url origin >/dev/null 2>&1 || die "No 'origin' remote."
[[ -z "$(git status --porcelain)" ]] || die "Uncommitted changes. Commit or stash first (new script? run: bash scripts/P2.sh init)."
echo "Fetching origin..."
git fetch --prune origin
has_ref() { git rev-parse --verify -q "$1" >/dev/null; }
has_ref origin/main || die "origin/main not found."
for f in apps/api/app/modules/auth/service.py apps/mobile/src/api/http.ts; do
  git cat-file -e "origin/main:$f" 2>/dev/null || die "P1 is not merged into main (missing $f)."
done
if git grep -q "SEED_PENDING" origin/main -- . ':!scripts'; then
  die "main still has unfinished files (SEED_PENDING)."
fi

switch_to() {
  local branch="$1"
  if has_ref "refs/heads/$branch"; then
    git checkout "$branch"
    if has_ref "refs/remotes/origin/$branch"; then git merge --ff-only "origin/$branch"; fi
  elif has_ref "refs/remotes/origin/$branch"; then
    git checkout -b "$branch" "origin/$branch"
  else
    git checkout --no-track -b "$branch" origin/main
  fi
}

# ---------------------------------------------------------------- seed writers
# write <path> : content from stdin, never overwrites
write() {
  local path="$1"
  mkdir -p "$(dirname "$path")"
  if [[ -e "$path" ]]; then cat >/dev/null; echo "  kept    $path"
  else cat >"$path"; echo "  created $path"; fi
  FILES+=("$path")
}
# py|ts <path> <purpose> <prompt> <debug> <tests>
py() {
  write "$1" <<EOF
"""
SEED_PENDING
FILE PURPOSE: $2
PROMPT FOR LLM IMPLEMENTATION:
$3
DEBUGGING:
# $4
OFFLINE DOCKER TEST CASES:
$5
"""
EOF
}
ts() {
  write "$1" <<EOF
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

contract() {
  cat <<'EOF'

================ P2 CONTRACT (both follow) ================
Base /api/v1. Same envelope, auth and roles as P1.  B = /businesses/{bid}
GET|POST B/meal-plans {name,meal_types,monthly_price_paise,skip_credit_paise,min_skip_days,extra_price_paise}
POST B/plan-subscriptions {membership_id,meal_plan_id,starts_on}
PUT B/properties/{pid}/meal-cutoffs {cutoffs:[{meal_type,cutoff_time,day_offset}]}
GET|PUT B/properties/{pid}/menus  (?from&to | {menu_date,meal_type,items})
GET /memberships/{mid}/meals?from&to -> [{date,meal_type,items,skip_id,cutoff_at,closed,extra_price_paise,extra_orders}]
POST /memberships/{mid}/meal-skips {dates,meal_types} -> {accepted,rejected:[{date,meal_type,code}]}
DELETE /memberships/{mid}/meal-skips/{id}
POST /memberships/{mid}/extra-orders {meal_date,meal_type,quantity}
DELETE /memberships/{mid}/extra-orders/{id}   (new; missing from TDR)
POST B/meal-closures {property_id,closed_on,meal_type,reason?}
GET B/kitchen-counts?property_id&date&meal_type -> {regular,skipped,extra,total}
GET B/deliveries (same query) | PATCH B/deliveries/{id} {delivered:true}
POST /users/me/device-tokens {token,platform}
POST|GET /tickets {business_id?,category,subject,body}
POST /tickets/{id}/messages {body,s3_key?} | PATCH /tickets/{id} {status}
GET|POST B/notices {property_id,title,body}
meal_type: breakfast|lunch|dinner. Dates are Asia/Kolkata. Money in paise.
cutoff_at = (meal_date + day_offset days) at cutoff_time IST; skip allowed only if now < cutoff_at.
total = regular - skipped + extra (0 if closed).
Ticket: open -> acknowledged -> resolved -> closed; creator may reopen resolved.
Error codes: CUTOFF_PASSED, MEAL_CLOSED, ALREADY_SKIPPED
Push data: {"screen":"ticket"|"menu"|"notice","id":"..."}
===========================================================
EOF
}

# ---------------------------------------------------------------- Abhishek
seed_abhishek() {
  local a=apps/api/app m=apps/api/app/modules d

  py apps/api/alembic/versions/0003_meals_tickets_outbox.py "P2 tables." \
"1. down_revision = the 0002 revision. meal_plans (with extra_price_paise), plan_subscriptions,
   meal_cutoffs, menus, meal_skips, meal_closures, extra_orders, deliveries, tickets,
   ticket_messages, notices, notifications, device_tokens, outbox_events.
2. Every tenant table has business_id with forced RLS (tickets may be NULL for platform support).
3. Unique: skip (membership_id, meal_date, meal_type); delivery (same three); closure
   (property_id, closed_on, meal_type); notifications.dedupe_key. Working downgrade." \
'print("[DEBUG] applying 0003")' \
"- Upgrade/downgrade/upgrade; duplicates rejected; tenant B cannot read A."

  py $m/meals/router.py "meal endpoints." \
"1. All meal-plan, subscription, cutoff, menu, meals view, skip, extra and closure routes.
2. Members act only on their own membership; menu:write for owner or permitted staff." \
'print(f"[DEBUG] path={request.url.path}")' "- Permission matrix per route."
  py $m/meals/service.py "meal rules." \
"1. Server time decides cutoffs; inject a clock for tests. No cutoff configured: cutoff is
   00:00 of the meal date.
2. Skipping twice is safe; cancelling also obeys the cutoff; a cancelled skip can be redone.
3. Copy plan price, skip credit, min days and extra price onto the subscription/order.
4. Write skip and outbox row in one transaction." \
'print(f"[DEBUG] cutoff_at={cutoff_at} now={now}")' \
"- One second before, exactly at and after cutoff; day_offset -1; month boundary."
  py $m/meals/kitchen.py "kitchen counts and deliveries." \
"1. kitchen count per the contract, only active or on_notice members whose plan covers the meal.
2. ensure_deliveries(): idempotent rows for counted members with a delivery_address.
3. Routes need kitchen:read / delivery:write; staff never receive money fields." \
'print(f"[DEBUG] regular={regular} skipped={skipped} extra={extra}")' \
"- Closure gives 0; skipped member has no delivery; repeat call adds no rows."

  py $m/tickets/router.py "complaints." \
"1. Contract routes; food, hygiene, room, utility, billing, safety, other. safety is urgent.
2. Enforce status transitions and who may make them; creator or that business only.
3. Photos use keys issued by the server." \
'print(f"[DEBUG] ticket={ticket.id} status={ticket.status}")' \
"- Illegal transition 409; outsider 404."
  py $m/notices/router.py "notices and device tokens." \
"1. Owner or permitted staff post; members of the property read.
2. POST /users/me/device-tokens upserts by token; remove it on sign-out." \
'print(f"[DEBUG] notice={notice.id}")' "- Other property's member sees nothing."

  py $a/providers/push.py "push sending." \
"1. PushProvider with FakePushProvider and ExpoPushProvider (Expo push service).
2. Delete tokens reported as DeviceNotRegistered. Refuse fake in production." \
'print(f"[DEBUG] tickets={len(results)}")' "- Dead token is removed."
  py $a/worker/main.py "background worker: python -m app.worker.main." \
"1. asyncio loop: publish outbox every few seconds, run scheduled jobs in IST, stop cleanly
   on SIGTERM. Run business-scoped work with that business's RLS setting." \
'print(f"[DEBUG] tick pending={pending}")' "- One failing job does not stop the loop."
  py $a/worker/outbox.py "reliable notifications." \
"1. Claim rows with FOR UPDATE SKIP LOCKED; create notifications with dedupe_key; send push.
2. Up to 5 retries with backoff, then mark failed." \
'print(f"[DEBUG] event={event.event_type}")' \
"- Two workers send once; provider outage retries."
  py $a/worker/jobs.py "scheduled jobs." \
"1. meal_cutoff_job every 5 min: create deliveries and notify owner/staff once per meal.
2. ticket_autoclose_job daily 02:00: close resolved tickets with 7 quiet days." \
'print(f"[DEBUG] job={name}")' "- Running a job twice has no extra effect."

  for d in $m/meals $m/tickets $m/notices $a/worker; do
    py $d/__init__.py "package marker." "1. Keep empty apart from a short docstring." 'none' "- Package imports."
  done
  for d in meals kitchen tickets notices worker; do
    py apps/api/tests/test_$d.py "tests for $d." \
"1. Cover every test case in the related files on real PostgreSQL, fake push, fixed clock." \
'print(response.json())' "- Passes offline in Docker."
  done
}

guide_abhishek() {
  cat <<'EOF'

ALSO EDIT (yours only): apps/api/app/db/models.py, main.py, core/config.py,
  providers/storage.py (allow JPG/PNG for tickets), .env.example (PUSH_PROVIDER),
  docker-compose.yml and docker-compose.test.yml (add "worker"), tests/conftest.py

GUIDE: models -> migration -> meals -> kitchen -> tickets, notices -> push -> worker -> tests.
TEST:
  uv run ruff check . && uv run ruff format --check .
  uv run mypy apps/api/app && uv run bandit -r apps/api/app
  docker compose -f docker-compose.test.yml build
  docker compose -f docker-compose.test.yml run --rm tests
  docker compose -f docker-compose.test.yml down -v
EOF
}

# ---------------------------------------------------------------- Harshlata
screen() {
  ts "apps/mobile/$1" "$2" "$3
- All text via i18n (en, hi); loading, empty, error and offline states; 48x48 touch targets." \
"console.log('[DEBUG] screen state', state)" "$4"
}

seed_harshlata() {
  local s=apps/mobile/src
  ts $s/api/meals.ts "meal, kitchen and delivery calls." "1. Typed functions for the meal routes in the contract." \
"console.log('[DEBUG] call', path)" "- Correct method, path and body."
  ts $s/api/support.ts "ticket, notice and device token calls." "1. Typed functions for those contract routes." \
"console.log('[DEBUG] call', path)" "- Correct method, path and body."
  ts $s/offline/delivery-queue.ts "offline delivery ticks." \
"1. expo-sqlite cache of delivery list and kitchen count with last_updated.
2. Queue only delivery ticks; send in order when online; keep failed ones; clear on sign-out.
3. Never queue skips or extra orders." \
"console.log('[DEBUG] queued', count)" "- Offline tick syncs once after reconnect."
  ts $s/features/push.ts "push notifications." \
"1. Ask permission with an explanation, register the Expo token, open the screen named in data." \
"console.log('[DEBUG] permission', status)  // never log the token" "- Denied permission does not break the app."

  screen "app/(member)/home.tsx" "M01 today's menu and notices." "1. Next meal with cutoff and Skip button." "- Skip disabled after cutoff."
  screen "app/(member)/meals.tsx" "M02 meal calendar." "1. Skip or undo per meal; change only after server confirms; show rejected dates." "- CUTOFF_PASSED shows a clear message."
  screen "app/(member)/extra-order.tsx" "M03 extra box." "1. Quantity, price in rupees, order and cancel." "- Total is correct."
  screen "app/(member)/tickets/index.tsx" "M10 my tickets." "1. List with status badges." "- Empty state."
  screen "app/(member)/tickets/new.tsx" "M11 new ticket." "1. Category, subject, text, optional photo." "- Required fields enforced."
  screen "app/tickets/[id].tsx" "M12 and O25 ticket thread for both sides." "1. Messages; actions allowed for the role and status." "- Member can reopen a resolved ticket."
  screen "app/(member)/notices.tsx" "M21 notices." "1. Newest first." "- Empty state."
  screen "app/(owner)/home.tsx" "O02 today." "1. Headcount large, pending join requests, open tickets. No money until P3." "- Values match mocks."
  screen "app/(owner)/kitchen.tsx" "O03 kitchen count." "1. Meal and date picker; regular, skipped, extra, cook-for total; offline cache." "- Shows last updated offline."
  screen "app/(owner)/delivery.tsx" "O04 delivery list." "1. Name, address, boxes, tick; 'waiting to sync' when queued." "- Offline tick is marked."
  screen "app/(owner)/menu.tsx" "O05 menu editor." "1. Week view, add items, copy previous day." "- Save updates the week."
  screen "app/(owner)/meal-plans.tsx" "O06 plans and member subscription." "1. Enter rupees, send paise." "- Rupee to paise is exact."
  screen "app/(owner)/cutoffs.tsx" "O07 cutoffs and closures." "1. Time per meal, same or previous day; close a meal with confirmation." "- Previous-day cutoff saves day_offset -1."
  screen "app/(owner)/tickets.tsx" "O24 ticket list." "1. Urgent first; filter by status." "- Safety ticket is pinned."
  screen "app/(owner)/notices.tsx" "O26 post notice." "1. Title, body, property." "- Empty title blocked."
  screen "app/(admin)/tickets.tsx" "A09 platform support tickets." "1. Tickets without a business, admins only." "- Hidden for non-admins."
  screen "app/(staff)/index.tsx" "staff home." "1. Links to kitchen and delivery by permission, reusing those screens." "- No permission, no link."
  ts apps/mobile/tests/meals.test.tsx "meal tests." "1. Skip, cutoff error, extra order, plan money conversion." "screen.debug()" "- Passes offline."
  ts apps/mobile/tests/delivery.test.tsx "delivery and ticket tests." "1. Offline queue, sync once, ticket actions by role." "screen.debug()" "- Passes offline."
}

guide_harshlata() {
  cat <<'EOF'

ALSO EDIT (yours only): apps/mobile/package.json, app.json (notifications),
  app/_layout.tsx (tabs per role, push handling), src/i18n/, src/store/session.ts

INSTALL (from apps/mobile):
  npx expo install expo-sqlite expo-notifications expo-device expo-image-picker \
    @react-native-community/netinfo

GUIDE: api -> offline queue -> push -> member screens -> owner and staff screens -> tests.
  Use a mocked API until integration.
TEST (from apps/mobile):
  npm run lint && npm run typecheck && npm test
  npx expo start   (push needs a development build on a real phone, not Expo Go on Android)
EOF
}

push_steps() {
  cat <<EOF

WHEN TESTS PASS:
  git grep --untracked -n "SEED_PENDING" -- apps        (must print nothing)
  git add -A && git status                              (no .env or key files)
  git commit -m "$1"
  git push -u origin $2
When BOTH branches are pushed: bash scripts/P2.sh -> 3
EOF
}

integrate() {
  for b in p2_abhishek p2_harshlata; do
    has_ref "refs/remotes/origin/$b" || die "origin/$b is not pushed yet."
  done
  switch_to p2
  for b in origin/main origin/p2_abhishek origin/p2_harshlata; do
    echo "Merging $b ..."
    git merge --no-ff --no-edit "$b" || die "Conflict: fix, git add -A && git commit, then choose 3 again."
  done
  if git grep -n "SEED_PENDING" -- apps; then echo "WARNING: unfinished files above."; fi
  contract
  cat <<'EOF'

TEST ALL OF P2 (and repeat the P1 sign-in check):
  uv sync --frozen && (cd apps/mobile && npm ci)
  just verify && just up && just api-test
  (cd apps/mobile && npx expo start)

CHECKLIST (two phones):
  [ ] Owner creates plan, menu, cutoff; member is subscribed
  [ ] Skip before cutoff lowers the count; after cutoff it is refused
  [ ] Extra order raises the count; closed meal shows 0
  [ ] Delivery tick in flight mode syncs after reconnect
  [ ] Ticket: create, reply, resolve, reopen; push opens the right screen
  [ ] Stop the worker, post a notice, start it: the push arrives once

THEN:
  git push -u origin p2
  Pull request p2 -> main; the other person reviews; CI green; merge.
  git checkout main && git pull
  git tag v0.3.0-p2 && git push origin v0.3.0-p2
EOF
}

echo
echo "Who is running P2?"
echo "  1) Abhishek     -> branch p2_abhishek  (backend)"
echo "  2) Harshlata    -> branch p2_harshlata (app)"
echo "  3) Integration  -> branch p2 (merge both and test)"
read -rp "Choose 1, 2 or 3: " choice

intro() {
  echo
  echo "MessMate P2: mess operations - meals, kitchen, delivery, push, tickets, notices."
  contract
  echo "YOUR NEW FILES:"
  printf '  - %s\n' "${FILES[@]}"
}

case "$choice" in
  1) switch_to p2_abhishek; seed_abhishek; intro; guide_abhishek
     push_steps "feat(api): add mess operations" p2_abhishek ;;
  2) switch_to p2_harshlata; seed_harshlata; intro; guide_harshlata
     push_steps "feat(mobile): add mess operations" p2_harshlata ;;
  3) integrate ;;
  *) die "Invalid choice." ;;
esac
