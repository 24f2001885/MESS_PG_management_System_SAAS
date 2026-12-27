# MessMate: Development Workflow Report

Full scope (Android, iOS, web, API), two developers, about 34 weeks (estimate).
The commands and configs below are starter templates. They have not been run against a real repository.

## 1. Tools

| Job                                      | Tool                                      |
| ---------------------------------------- | ----------------------------------------- |
| One command entry point                  | Make                                      |
| Packages                                 | pnpm workspaces (monorepo)                |
| Lint and format (TypeScript)             | ESLint, Prettier                          |
| Lint and format (Python scripts, if any) | Ruff                                      |
| Type check                               | `tsc --noEmit`                            |
| Unit and API tests                       | Jest, Supertest                           |
| Web and app journeys                     | Playwright, Maestro                       |
| Load test                                | k6                                        |
| Containers                               | Docker Compose                            |
| CI/CD                                    | GitHub Actions, GitHub Container Registry |
| App builds and updates                   | EAS Build, EAS Update                     |

## 2. Repository

```
messmate/
  apps/        api/  worker/  web/  mobile/
  packages/    shared/          # types and validation schemas
  tools/                        # optional Python scripts
  infra/                        # compose files, deploy scripts
  .github/workflows/
  Makefile
```

## 3. Makefile

Recipe lines must start with a tab, not spaces.

```make
.DEFAULT_GOAL := help
COMPOSE := docker compose
TEST    := docker compose -f docker-compose.test.yml

.PHONY: help setup up down logs migrate seed mobile lint format typecheck test e2e ci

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

mobile:     ## Start Expo
	pnpm --filter mobile start

lint:       ## Check style
	pnpm eslint . --max-warnings=0
	pnpm prettier --check .
	@if [ -n "$$(git ls-files '*.py')" ]; then ruff check . && ruff format --check .; fi

format:     ## Fix style
	pnpm eslint . --fix
	pnpm prettier --write .
	@if [ -n "$$(git ls-files '*.py')" ]; then ruff check --fix . && ruff format .; fi

typecheck:  ## Check types
	pnpm -r typecheck

test:       ## Unit and API tests in Docker
	$(TEST) run --rm --build tests; status=$$?; $(TEST) down -v; exit $$status

e2e:        ## Web journeys (stack must be running)
	pnpm test:e2e

ci: lint typecheck test ## Everything a pull request must pass
```

Define `db:migrate`, `db:seed` and `test:e2e` in the root `package.json`, and `typecheck` in each workspace. The test container runs migrations before the tests and has no internet access.

## 4. Daily workflow

1. Pick a GitHub issue that takes 1 to 3 days.
2. `git switch -c feat/meal-skip`
3. `make up`, then write the code and its tests.
4. `make format`, then `make ci`.
5. Open a pull request. The other developer reviews it.
6. Squash merge to `main`, check staging on a real phone, close the issue.

**Done means:** tests pass, permissions and tenant isolation are checked, Hindi and English text is added, and loading, empty and error states exist.

## 5. CI: `.github/workflows/ci.yml`

```yaml
name: ci
on:
  pull_request:
  push:
    branches: [main]
permissions:
  contents: read
jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: corepack enable
      - uses: actions/setup-node@v4
        with:
          node-version: 24
          cache: pnpm
      - run: pnpm install --frozen-lockfile
      - run: pipx install ruff
      - run: make ci
```

Pin the Ruff version once you have Python code. Add dependency and secret scanning as a separate job.

## 6. Delivery

| Trigger         | Action                                                                                                                         |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Merge to `main` | After CI passes, build `messmate-api` and `messmate-web`, tag with the commit ID, deploy to staging on your server, smoke test |
| Tag `v*`        | Promote the same images to AWS production, migrate, roll out, health check                                                     |
| Mobile release  | EAS Build, then TestFlight and Play testing, then store release                                                                |

- The API and worker share one image with different commands.
- The web app must read environment settings at run time. `NEXT_PUBLIC_` values are fixed at build time, which would stop one image working in both environments.
- Run migrations once per release, before the new containers start.
- Change the database in steps: add, move data, remove in a later release.
- To roll back, redeploy the previous image. Never edit ledger rows.

## 7. Testing

| Level    | When                      | Must cover                                                             |
| -------- | ------------------------- | ---------------------------------------------------------------------- |
| Unit     | Every pull request        | Billing, pro-rata, utility split, cutoffs                              |
| API      | Every pull request        | Permissions, tenant isolation, duplicate webhooks, concurrent payments |
| Journeys | Weekly and before release | Join, skip meal, bill, pay, ticket                                     |
| Load     | Before launch             | Meal cutoff peak, month-start bill run                                 |
| Restore  | Monthly                   | Backup restores and totals match                                       |

Coverage targets: 90% of lines for billing, 75% overall.

## 8. Phases

| Weeks | Stage      | Person A                           | Person B                            | Exit check                 |
| ----- | ---------- | ---------------------------------- | ----------------------------------- | -------------------------- |
| 1–2   | Setup      | Repo, pipeline, server             | Interviews, designs, accounts       | `make ci` passes           |
| 3–7   | Foundation | Login, roles, isolation, audit     | App shell, admin, setup, CSV import | OTP login works on staging |
| 8–12  | Mess       | Skips, cutoffs, headcount, push    | Menu, extras, delivery, tickets     | Cook sees correct count    |
| 13–18 | Money      | Ledger, invoices, Razorpay         | Payments, cash, reminders, reports  | Bills match ledger         |
| 19–23 | PG         | Rent, deposit, utilities           | Beds, check-in, check-out           | Combined bill is correct   |
| 24–28 | Pilot      | WhatsApp, subscriptions            | Photo import, Hindi, onboarding     | 5 to 10 owners using it    |
| 29–34 | Launch     | Referrals, spin, load and security | Discovery, reviews, ads, offers     | Both stores approve        |
| Later | Expand     | Inventory, analytics               | Languages, cities                   | Demand per city            |

## 9. Release checklist

- [ ] `make ci` passes on the release commit
- [ ] Staging smoke test passes
- [ ] Database backup taken
- [ ] Migration works with the previous app version
- [ ] Not close to a meal cutoff or the month-start bill run
- [ ] Previous image tag noted for rollback
- [ ] Errors and queue backlog watched for 30 minutes afterwards
