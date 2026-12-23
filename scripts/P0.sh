#!/usr/bin/env bash
# P0.sh - MessMate, Phase 0: foundation
# Usage:  bash scripts/P0.sh init   (run ONCE by one person, on main)
#         bash scripts/P0.sh        (menu: Abhishek / Harshlata / Integration)
set -euo pipefail

FILES=()
die() { echo "ERROR: $*" >&2; exit 1; }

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

git rev-parse --is-inside-work-tree >/dev/null 2>&1 || die "Run this inside your git repository."
cd "$(git rev-parse --show-toplevel)"

# ---------------------------------------------------------------- one-time setup
if [[ "${1:-}" == "init" ]]; then
  seed .gitignore <<'EOF'
.env
.env.*
!.env.example
__pycache__/
.venv/
.pytest_cache/
.mypy_cache/
.ruff_cache/
.coverage
node_modules/
.expo/
dist/
*.keystore
*.jks
*.p8
*.p12
*.mobileprovision
google-services.json
GoogleService-Info.plist
EOF
  seed .gitattributes <<'EOF'
* text=auto eol=lf
*.ps1 text eol=crlf
*.png binary
*.jpg binary
EOF
  cat <<'EOF'

Now run these ONCE, then tell your partner to pull:
  git checkout -B main
  git add .gitignore .gitattributes scripts/P0.sh
  git commit -m "chore(repo): add P0 script and git settings"
  git push -u origin main
EOF
  exit 0
fi

# ---------------------------------------------------------------- common checks
git remote get-url origin >/dev/null 2>&1 || die "No 'origin' remote. Run: git remote add origin <url>"
[[ -z "$(git status --porcelain)" ]] || die "You have uncommitted changes. Commit or stash them first."
echo "Fetching origin..."
git fetch --prune origin
git rev-parse --verify -q origin/main >/dev/null || die "origin/main not found. Run 'bash scripts/P0.sh init' first."

has_ref() { git rev-parse --verify -q "$1" >/dev/null; }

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

project_info() {
  cat <<'EOF'

================ PROJECT ================
MessMate: one Android + iOS app for mess and PG owners, staff and members.
No web app.
Stack : React Native (Expo, TypeScript) | FastAPI (Python 3.13)
        PostgreSQL 17 + PostGIS | Valkey 8 | Docker
P0 goal: project runs and tests in Docker, and the app shows the API health.

Shared contract (both of you must follow it):
  GET /api/v1/health
  200 {"data":{"status":"ok","database":"ok","cache":"ok"}}
  503 {"error":{"code":"SERVICE_UNAVAILABLE","message":"..."}}
  API port: 4000
Naming: snake_case variables and functions, PascalCase classes and components.
=========================================
EOF
}

list_files() {
  echo
  echo "YOUR FILES TO EDIT:"
  printf '  - %s\n' "${FILES[@]}"
}

# ---------------------------------------------------------------- Abhishek
seed_abhishek() {
  seed pyproject.toml <<'EOF'
# SEED_PENDING
# FILE PURPOSE: Python project, dependencies and tool settings (managed by uv).
# PROMPT FOR LLM IMPLEMENTATION:
# 1. Project "messmate-api", Python >=3.13. Deps: fastapi, uvicorn, pydantic-settings,
#    sqlalchemy[asyncio], asyncpg, alembic, redis.
# 2. Dev group: pytest, pytest-cov, pytest-asyncio, httpx, hypothesis, schemathesis,
#    ruff, mypy, bandit, pip-audit, pre-commit, commitizen.
# 3. Configure ruff (lint + format), mypy strict on apps/api/app, pytest testpaths
#    apps/api/tests with pythonpath apps/api, commitizen conventional commits.
# DEBUGGING:
# uv tree
# OFFLINE DOCKER TEST CASES:
# - "uv sync --frozen" succeeds while the test image is built.
EOF
  seed .env.example <<'EOF'
# SEED_PENDING
# FILE PURPOSE: names of environment variables, with safe local values only.
# PROMPT FOR LLM IMPLEMENTATION:
# 1. APP_ENV, API_PORT=4000, DATABASE_URL (postgresql+asyncpg), VALKEY_URL (redis://),
#    POSTGRES_USER, POSTGRES_PASSWORD, POSTGRES_DB.
# 2. No real secrets.
# DEBUGGING:
# docker compose config
# OFFLINE DOCKER TEST CASES:
# - docker compose config succeeds after "cp .env.example .env".
EOF
  seed apps/api/app/__init__.py <<'EOF'
"""
SEED_PENDING
FILE PURPOSE: marks the API package.
PROMPT FOR LLM IMPLEMENTATION:
1. Define __version__ = "0.1.0".
DEBUGGING:
# print(f"[DEBUG] api version {__version__}")
OFFLINE DOCKER TEST CASES:
- "import app" works inside the test container.
"""
EOF
  seed apps/api/app/main.py <<'EOF'
"""
SEED_PENDING
FILE PURPOSE: FastAPI application entry point.
PROMPT FOR LLM IMPLEMENTATION:
1. create_app() factory; include the health router under /api/v1.
2. Add a request_id middleware and JSON logs.
3. Errors use {"error":{"code","message","details","request_id"}}.
4. Close database and cache connections on shutdown (lifespan).
DEBUGGING:
# print(f"[DEBUG] routes={[r.path for r in app.routes]}")
OFFLINE DOCKER TEST CASES:
- App starts and /openapi.json lists /api/v1/health.
- Unknown route returns 404 in the error shape.
"""
EOF
  seed apps/api/app/core/config.py <<'EOF'
"""
SEED_PENDING
FILE PURPOSE: typed settings from environment variables.
PROMPT FOR LLM IMPLEMENTATION:
1. Settings (pydantic-settings): app_env, api_port, database_url, valkey_url.
2. Cached get_settings(); fail at startup if a required value is missing.
DEBUGGING:
# print(f"[DEBUG] app_env={settings.app_env}")  # never print URLs or passwords
OFFLINE DOCKER TEST CASES:
- Missing database_url raises a validation error.
"""
EOF
  seed apps/api/app/db/session.py <<'EOF'
"""
SEED_PENDING
FILE PURPOSE: async PostgreSQL and Valkey connections.
PROMPT FOR LLM IMPLEMENTATION:
1. SQLAlchemy async engine and get_session() dependency.
2. Valkey client via redis.asyncio and get_cache() dependency.
3. check_database() and check_cache() return bool, 2 second timeout.
DEBUGGING:
# print(f"[DEBUG] db_ok={db_ok} cache_ok={cache_ok}")
OFFLINE DOCKER TEST CASES:
- Both checks return True with the Compose services running.
- A wrong host returns False without raising.
"""
EOF
  seed apps/api/app/routers/health.py <<'EOF'
"""
SEED_PENDING
FILE PURPOSE: health endpoint.
PROMPT FOR LLM IMPLEMENTATION:
1. GET /health returns 200 {"data":{"status":"ok","database":"ok","cache":"ok"}}.
2. If database or cache is down: 503, error code SERVICE_UNAVAILABLE.
3. No authentication; do not expose versions or hosts.
DEBUGGING:
# print(f"[DEBUG] health db={db_ok} cache={cache_ok}")
OFFLINE DOCKER TEST CASES:
- 200 when both services are up; 503 when either check is mocked False.
"""
EOF
  seed apps/api/alembic.ini <<'EOF'
# SEED_PENDING
# FILE PURPOSE: Alembic migration settings.
# PROMPT FOR LLM IMPLEMENTATION:
# 1. Standard async Alembic config with script_location = %(here)s/alembic.
# 2. Do not put a database URL here. Also create alembic/script.py.mako.
# DEBUGGING:
# alembic -c apps/api/alembic.ini current
# OFFLINE DOCKER TEST CASES:
# - "alembic upgrade head" succeeds on an empty database.
EOF
  seed apps/api/alembic/env.py <<'EOF'
"""
SEED_PENDING
FILE PURPOSE: Alembic async environment.
PROMPT FOR LLM IMPLEMENTATION:
1. Read database_url from app.core.config.
2. Also create versions/0001_enable_extensions.py enabling postgis and citext,
   with a working downgrade.
DEBUGGING:
# print("[DEBUG] running migrations")
OFFLINE DOCKER TEST CASES:
- upgrade, downgrade, upgrade all succeed.
"""
EOF
  seed apps/api/tests/conftest.py <<'EOF'
"""
SEED_PENDING
FILE PURPOSE: shared pytest fixtures.
PROMPT FOR LLM IMPLEMENTATION:
1. Async HTTP client fixture (httpx ASGITransport) for create_app().
2. Settings from the test environment; no internet access.
DEBUGGING:
# print("[DEBUG] test client ready")
OFFLINE DOCKER TEST CASES:
- pytest collects with no errors.
"""
EOF
  seed apps/api/tests/test_health.py <<'EOF'
"""
SEED_PENDING
FILE PURPOSE: tests for the health contract.
PROMPT FOR LLM IMPLEMENTATION:
1. Test the 200 body exactly.
2. Test 503 for database down and for cache down.
DEBUGGING:
# print(response.json())
OFFLINE DOCKER TEST CASES:
- All three tests pass with coverage of health.py at 100%.
"""
EOF
  seed apps/api/tests/hurl/health.hurl <<'EOF'
# SEED_PENDING
# FILE PURPOSE: API smoke request.
# PROMPT FOR LLM IMPLEMENTATION:
# 1. GET {{base_url}}/api/v1/health, expect 200 and data.status == "ok".
# DEBUGGING:
# hurl --verbose --variable base_url=http://localhost:4000 apps/api/tests/hurl/health.hurl
# OFFLINE DOCKER TEST CASES:
# - Passes against the running api service.
EOF
  seed infra/docker/api.Dockerfile <<'EOF'
# SEED_PENDING
# FILE PURPOSE: API image with "runtime" and "test" targets (build context: repo root).
# PROMPT FOR LLM IMPLEMENTATION:
# 1. python:3.13-slim, install a pinned uv, "uv sync --frozen".
# 2. Run as a non-root user; runtime starts uvicorn app.main:create_app --factory on 4000.
# 3. test target includes dev dependencies and tests.
# DEBUGGING:
# docker build --progress=plain -f infra/docker/api.Dockerfile --target test .
# OFFLINE DOCKER TEST CASES:
# - Image builds; hadolint reports no errors.
EOF
  seed docker-compose.yml <<'EOF'
# SEED_PENDING
# FILE PURPOSE: local development services.
# PROMPT FOR LLM IMPLEMENTATION:
# 1. postgres (postgis/postgis:17-3.5), valkey (valkey/valkey:8), api.
# 2. Health checks; api waits for both and runs "alembic upgrade head" before start.
# 3. Publish 4000; named volume for postgres; values from .env.
# DEBUGGING:
# docker compose logs -f api
# OFFLINE DOCKER TEST CASES:
# - "docker compose up -d --build" gives healthy services and health returns 200.
EOF
  seed docker-compose.test.yml <<'EOF'
# SEED_PENDING
# FILE PURPOSE: isolated test run with no internet.
# PROMPT FOR LLM IMPLEMENTATION:
# 1. postgres, valkey and a "tests" service (Dockerfile target test) on an internal network.
# 2. tests runs migrations then pytest with coverage. Throwaway values, no .env needed.
# DEBUGGING:
# docker compose -f docker-compose.test.yml logs tests
# OFFLINE DOCKER TEST CASES:
# - "docker compose -f docker-compose.test.yml run --rm tests" exits 0.
EOF
}

guide_abhishek() {
  cat <<'EOF'

GUIDE (Abhishek):
  1. Give each seeded file to your LLM in this order: pyproject, .env.example, app/,
     alembic, Docker files, tests. Delete the SEED_PENDING line when a file is done.
  2. cp .env.example .env
  3. uv lock && uv sync

TEST LOCALLY:
  uv run ruff check . && uv run ruff format --check .
  uv run mypy apps/api/app
  uv run bandit -r apps/api/app
  docker compose -f docker-compose.test.yml build
  docker compose -f docker-compose.test.yml run --rm tests
  docker compose -f docker-compose.test.yml down -v
  docker compose up -d --build
  curl http://localhost:4000/api/v1/health
  docker compose down
EOF
}

# ---------------------------------------------------------------- Harshlata
seed_harshlata() {
  seed justfile <<'EOF'
# SEED_PENDING
# FILE PURPOSE: the single list of project commands.
# PROMPT FOR LLM IMPLEMENTATION:
# 1. Recipes: setup, up, down, lint, format, typecheck, test, api-test, security, verify.
# 2. API: uv run ruff/mypy/bandit; tests via docker-compose.test.yml;
#    api-test: hurl and schemathesis against http://localhost:4000.
# 3. Mobile: npm run lint/typecheck/test in apps/mobile.
# 4. security also runs gitleaks; verify = lint typecheck test security.
# 5. Must work in bash and Windows PowerShell (set windows-shell).
# DEBUGGING:
# just --list
# OFFLINE DOCKER TEST CASES:
# - "just verify" exits non-zero if any step fails.
EOF
  seed Makefile <<'EOF'
# SEED_PENDING
# FILE PURPOSE: make wrapper around just.
# PROMPT FOR LLM IMPLEMENTATION:
# 1. One target per justfile recipe that only calls "just <name>". Use tab indents.
# DEBUGGING:
# make -n verify
# OFFLINE DOCKER TEST CASES:
# - "make -n verify" prints "just verify".
EOF
  seed dev.ps1 <<'EOF'
<#
SEED_PENDING
FILE PURPOSE: Windows wrapper around just.
PROMPT FOR LLM IMPLEMENTATION:
1. param($task="--list"); call just with it and return its exit code.
2. Print install help if just is missing.
DEBUGGING:
# Write-Host "[DEBUG] task=$task"
OFFLINE DOCKER TEST CASES:
- ".\dev.ps1 verify" behaves like "just verify".
#>
EOF
  seed .editorconfig <<'EOF'
# SEED_PENDING
# FILE PURPOSE: shared editor settings.
# PROMPT FOR LLM IMPLEMENTATION:
# 1. utf-8, LF, final newline; 4 spaces for Python, 2 for TS/JSON/YAML, tabs for Makefile.
# DEBUGGING:
# editorconfig-checker
# OFFLINE DOCKER TEST CASES:
# - Editor applies the indent rules.
EOF
  seed .pre-commit-config.yaml <<'EOF'
# SEED_PENDING
# FILE PURPOSE: checks before every commit.
# PROMPT FOR LLM IMPLEMENTATION:
# 1. Pinned hooks: ruff, ruff-format, gitleaks, hadolint, actionlint,
#    trailing whitespace, and commitizen on commit-msg.
# DEBUGGING:
# pre-commit run --all-files --verbose
# OFFLINE DOCKER TEST CASES:
# - A fake private key in a commit is blocked.
EOF
  seed .github/workflows/ci.yml <<'EOF'
# SEED_PENDING
# FILE PURPOSE: CI for pushes to p0* branches and pull requests to main.
# PROMPT FOR LLM IMPLEMENTATION:
# 1. Jobs: api (ruff, mypy, bandit, pip-audit, Docker tests), mobile (lint,
#    typecheck, jest), security (gitleaks), infra (hadolint, actionlint).
# 2. Skip a job cleanly if its folder is not on the branch yet. Pin action versions.
# DEBUGGING:
# actionlint
# OFFLINE DOCKER TEST CASES:
# - actionlint passes; a failing test fails the job.
EOF
  seed apps/mobile/SEED_SETUP.md <<'EOF'
<!--
SEED_PENDING
FILE PURPOSE: instructions to create the Expo project files (delete this file after).
PROMPT FOR LLM IMPLEMENTATION:
1. Create package.json, app.json, tsconfig.json (strict), eslint.config.js,
   jest.config.js for current stable Expo with Expo Router, Android and iOS only.
2. Scripts: start, android, ios, lint, typecheck, test.
3. Add i18next, react-i18next, expo-localization, jest-expo,
   @testing-library/react-native. Use "npx expo install" for compatible versions.
4. Commit package-lock.json.
DEBUGGING:
# npx expo-doctor
OFFLINE DOCKER TEST CASES:
- After install, lint, typecheck and test run without a network.
-->
EOF
  seed apps/mobile/app/_layout.tsx <<'EOF'
/*
SEED_PENDING
FILE PURPOSE: root layout.
PROMPT FOR LLM IMPLEMENTATION:
1. Expo Router Stack; load i18n; apply light and dark theme; safe areas.
DEBUGGING:
// console.log('[DEBUG] layout mounted')
OFFLINE DOCKER TEST CASES:
- Renders its child route without crashing.
*/
EOF
  seed apps/mobile/app/index.tsx <<'EOF'
/*
SEED_PENDING
FILE PURPOSE: P0 screen showing app name and server health.
PROMPT FOR LLM IMPLEMENTATION:
1. Call get_health() on open. States: loading, ok, error with a Retry button.
2. All text through i18n; buttons at least 48x48 with accessibility labels.
DEBUGGING:
// console.log('[DEBUG] health_state', health_state)
OFFLINE DOCKER TEST CASES:
- Mocked success shows "ok"; mocked failure shows Retry.
*/
EOF
  seed apps/mobile/src/api/client.ts <<'EOF'
/*
SEED_PENDING
FILE PURPOSE: API client.
PROMPT FOR LLM IMPLEMENTATION:
1. Base URL from EXPO_PUBLIC_API_URL; default http://10.0.2.2:4000 on the Android
   emulator and http://localhost:4000 on the iOS simulator.
2. get_health(): GET /api/v1/health, 5 second timeout, typed result, no throw.
DEBUGGING:
// console.log('[DEBUG] base_url', base_url)
OFFLINE DOCKER TEST CASES:
- 200 gives ok; 503, timeout and network error give an error result.
*/
EOF
  seed apps/mobile/src/theme/tokens.ts <<'EOF'
/*
SEED_PENDING
FILE PURPOSE: design tokens.
PROMPT FOR LLM IMPLEMENTATION:
1. Light/dark: primary #0F6B5C/#5FD0B8, accent #B45309/#F5B455,
   background #FAFAF7/#121615, surface #FFFFFF/#1C2220, text #1C2321/#EDF2F0.
2. Spacing on a 4-point grid; radius 8 and 12; body text 16.
DEBUGGING:
// console.log('[DEBUG] tokens', tokens)
OFFLINE DOCKER TEST CASES:
- Light and dark have the same keys.
*/
EOF
  seed apps/mobile/src/i18n/index.ts <<'EOF'
/*
SEED_PENDING
FILE PURPOSE: Hindi and English text.
PROMPT FOR LLM IMPLEMENTATION:
1. Set up i18next with device language, English fallback.
2. Create locales/en.json and locales/hi.json for the P0 screen.
DEBUGGING:
// console.log('[DEBUG] language', i18n.language)
OFFLINE DOCKER TEST CASES:
- en and hi contain the same keys.
*/
EOF
  seed apps/mobile/tests/health-screen.test.tsx <<'EOF'
/*
SEED_PENDING
FILE PURPOSE: tests for the P0 screen.
PROMPT FOR LLM IMPLEMENTATION:
1. Mock get_health; test loading, ok, error and retry. Compare en and hi keys.
DEBUGGING:
// screen.debug()
OFFLINE DOCKER TEST CASES:
- All tests pass with no network.
*/
EOF
  seed apps/mobile/tests/maestro/launch.yaml <<'EOF'
# SEED_PENDING
# FILE PURPOSE: device smoke test (emulator, not Docker).
# PROMPT FOR LLM IMPLEMENTATION:
# 1. Launch the app and assert the app name and health status are visible.
# DEBUGGING:
# maestro test --debug-output ./maestro-debug apps/mobile/tests/maestro/launch.yaml
# OFFLINE DOCKER TEST CASES:
# - Not run in Docker; passes on an emulator with the API running.
EOF
}

guide_harshlata() {
  cat <<'EOF'

GUIDE (Harshlata):
  1. Start with apps/mobile/SEED_SETUP.md, then the app files, tests, and last the
     tool files. Delete each SEED_PENDING line when done, and delete SEED_SETUP.md.
  2. Your API may not exist yet: build against the health contract with a mock.

TEST LOCALLY:
  cd apps/mobile && npm install
  npm run lint && npm run typecheck && npm test
  npx expo start          # check on an Android emulator or phone
  cd ../..
  just --list
  docker run --rm -v "$(pwd):/repo" zricethezav/gitleaks:latest dir /repo
EOF
}

push_steps() {
  cat <<EOF

WHEN TESTS PASS - COMMIT AND PUSH:
  git grep --untracked -n "SEED_PENDING" -- ${FILES[*]}
      (must print nothing)
  git add -A
  git status            # check that no .env or key file is listed
  git commit -m "$1"
  git push -u origin $2

Then tell your partner. When BOTH branches are pushed, one of you runs:
  bash scripts/P0.sh   ->  3) Integration
EOF
}

# ---------------------------------------------------------------- Integration
integrate() {
  for b in p0_abhishek p0_harshlata; do
    has_ref "refs/remotes/origin/$b" || die "origin/$b is not pushed yet."
  done
  switch_to p0
  for b in origin/main origin/p0_abhishek origin/p0_harshlata; do
    echo "Merging $b ..."
    if ! git merge --no-ff --no-edit "$b"; then
      echo "CONFLICT. Fix the files, then: git add -A && git commit" >&2
      echo "Then run this script again and choose 3." >&2
      exit 1
    fi
  done
  if git grep -n "SEED_PENDING" -- . ':!scripts'; then
    echo "WARNING: the files above are still unfinished."
  fi
  project_info
  cat <<'EOF'

BRANCH p0 IS READY. TEST EVERYTHING:
  cp -n .env.example .env
  uv sync --frozen
  (cd apps/mobile && npm ci)
  just setup
  just verify
  just up
  just api-test
  uv run pip-audit        # needs internet
  (cd apps/mobile && npx expo start)

CHECKLIST:
  [ ] App shows "ok" on Android (and on iOS if you have a Mac)
  [ ] "docker compose stop postgres" -> app shows error and Retry
  [ ] Language switches between English and Hindi with the phone setting
  [ ] A fake secret is blocked by pre-commit

THEN PUSH AND MERGE TO MAIN:
  git push -u origin p0
  Open a pull request p0 -> main. The other person reviews. CI must be green.
  Merge it on GitHub, then:
  git checkout main && git pull
  git tag v0.1.0-p0 && git push origin v0.1.0-p0
EOF
}

# ---------------------------------------------------------------- menu
echo
echo "Who is running P0?"
echo "  1) Abhishek     -> branch p0_abhishek"
echo "  2) Harshlata    -> branch p0_harshlata"
echo "  3) Integration  -> branch p0 (merge both and test)"
read -rp "Choose 1, 2 or 3: " choice

case "$choice" in
  1) switch_to p0_abhishek; echo; seed_abhishek; project_info; list_files; guide_abhishek
     push_steps "feat(api): complete P0 backend foundation" p0_abhishek ;;
  2) switch_to p0_harshlata; echo; seed_harshlata; project_info; list_files; guide_harshlata
     push_steps "feat(mobile): complete P0 app and tooling" p0_harshlata ;;
  3) integrate ;;
  *) die "Invalid choice." ;;
esac
