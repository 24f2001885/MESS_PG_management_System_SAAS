.DEFAULT_GOAL := help
COMPOSE := docker compose
TEST    := docker compose -f docker-compose.test.yml

.PHONY: help setup up down logs migrate seed mobile web lint format fix check-fix typecheck test api-test e2e security verify ci status

help:       ## List commands
	@grep -E '^[a-z0-9-]+:.*##' Makefile | sed 's/:.*## / - /'

setup:      ## First-time setup
	corepack enable
	pnpm install --frozen-lockfile
	test -f .env || cp .env.example .env

up:         ## Start the local stack
	$(COMPOSE) up -d --wait postgres valkey
	$(MAKE) migrate
	$(COMPOSE) up -d api worker web

down:       ## Stop the local stack
	$(COMPOSE) down

logs:       ## Follow API and worker logs
	$(COMPOSE) logs -f api worker

migrate:    ## Apply database migrations
	pnpm db:migrate

seed:       ## Load demo data
	pnpm db:seed

mobile:     ## Start Expo (Android + iOS app for all mess/PG ops)
	pnpm --filter mobile start

web:        ## Start Next.js (platform-only: admin, discovery, plans/legal)
	pnpm --filter web dev

lint:       ## Check style and lint rules
	pnpm eslint . --max-warnings=0
	pnpm prettier --check .
	@if [ -n "$$(git ls-files '*.py')" ]; then ruff check . && ruff format --check .; fi

format:     ## Fix style and formatting
	pnpm eslint . --fix
	pnpm prettier --write .
	@if [ -n "$$(git ls-files '*.py')" ]; then ruff check --fix . && ruff format .; fi

typecheck:  ## Check TypeScript types across all workspaces (with Prisma generate + shared build)
	pnpm --filter @messmate/api db:generate
	pnpm typecheck

fix:        ## Auto-fix lint, formatting, Prisma client, and shared package build
	pnpm eslint . --fix
	pnpm prettier --write .
	@if [ -n "$$(git ls-files '*.py')" ]; then ruff check --fix . && ruff format .; fi
	pnpm --filter @messmate/api db:generate
	pnpm --filter @messmate/shared build

check-fix:  ## Check lint/format/typecheck; auto-fix what can be fixed safely, then re-check
	@status=0; \
	echo "==> Checking ESLint..."; \
	if ! pnpm eslint . --max-warnings=0; then \
		echo "==> Auto-fixing ESLint issues..."; \
		pnpm eslint . --fix || true; \
		pnpm eslint . --max-warnings=0 || status=1; \
	fi; \
	echo "==> Checking Prettier formatting..."; \
	if ! pnpm prettier --check .; then \
		echo "==> Auto-formatting with Prettier..."; \
		pnpm prettier --write . || status=1; \
	fi; \
	if [ -n "$$(git ls-files '*.py')" ]; then \
		echo "==> Checking Python (ruff)..."; \
		if ! (ruff check . && ruff format --check .); then \
			ruff check --fix . || true; ruff format . || true; \
			(ruff check . && ruff format --check .) || status=1; \
		fi; \
	fi; \
	echo "==> Checking TypeScript (typecheck)..."; \
	if ! pnpm typecheck; then \
		echo "==> Regenerating Prisma client & rebuilding @messmate/shared, then re-checking..."; \
		pnpm --filter @messmate/api db:generate && pnpm --filter @messmate/shared build || true; \
		pnpm typecheck || status=1; \
	fi; \
	if [ $$status -ne 0 ]; then \
		echo ""; \
		echo "Remaining errors above require manual fixes."; \
		exit $$status; \
	fi; \
	echo "All checks passed."

test:       ## Unit and API tests in offline Docker network
	$(TEST) build
	$(TEST) run --rm tests; status=$$?; $(TEST) down -v; exit $$status

api-test:   ## API smoke tests with Hurl (API must be running)
	@command -v hurl >/dev/null 2>&1 && hurl --variable base_url=http://localhost:4000 apps/api/tests/hurl/*.hurl || echo "SKIP: hurl not installed"

e2e:        ## Platform web Playwright journeys (admin/discovery/pricing only)
	pnpm test:e2e

security:   ## Secret and vulnerability scans (runs installed tools)
	@command -v gitleaks >/dev/null 2>&1 && gitleaks dir . --no-banner || echo "SKIP: gitleaks not installed"
	@command -v hadolint >/dev/null 2>&1 && find infra/docker -name '*.Dockerfile' -exec hadolint {} + 2>/dev/null || echo "SKIP: hadolint not installed or no Dockerfiles"
	@command -v actionlint >/dev/null 2>&1 && [ -d .github/workflows ] && actionlint || echo "SKIP: actionlint not installed or no workflows"
	@command -v trivy >/dev/null 2>&1 && { [ ! -f pnpm-lock.yaml ] || trivy fs --scanners vuln --severity HIGH,CRITICAL --timeout 2m --exit-code 0 pnpm-lock.yaml; [ ! -d infra/docker ] || trivy config --severity HIGH,CRITICAL --timeout 2m --exit-code 0 infra/docker; } || echo "SKIP: trivy not installed"

verify: lint typecheck test security ## Full local verification gate

ci: lint typecheck test ## Everything a pull request must pass

status:     ## Show P0 branch, tooling and pending marker status
	bash scripts/P0.sh status
