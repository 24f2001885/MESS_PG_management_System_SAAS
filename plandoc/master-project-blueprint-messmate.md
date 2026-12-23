# MASTER PROJECT BLUEPRINT: MessMate
Docker + Git Milestone Workflow · Version 1.0 · 23 December 2026

## 1. Unified Directory Structure
pnpm monorepo. Tests sit under each app's `tests/`.

```text
messmate/
├── .github/workflows/            # ci.yml, deploy-staging.yml, deploy-production.yml, mobile-build.yml
├── apps/
│   ├── api/
│   │   ├── src/
│   │   │   ├── main.ts
│   │   │   ├── app.module.ts
│   │   │   ├── common/           # guards, decorators, filters, interceptors, idempotency
│   │   │   ├── config/
│   │   │   ├── database/         # prisma service, tenant context
│   │   │   ├── providers/        # otp, email, payment, whatsapp, push, ocr, storage (+ fakes)
│   │   │   └── modules/          # each: *.module, *.controller, *.service, dto/
│   │   │       ├── auth/  users/  businesses/  members/
│   │   │       ├── meals/  stays/  billing/  payments/  expenses/  reports/
│   │   │       ├── tickets/  notices/  reviews/  discovery/  ads/
│   │   │       ├── messaging/  imports/  subscriptions/  referrals/
│   │   │       └── admin/  webhooks/  jobs/
│   │   ├── prisma/               # schema.prisma, migrations/, seed.ts
│   │   └── tests/                # unit/, integration/
│   ├── worker/
│   │   ├── src/                  # main.ts, processors/, schedules/
│   │   └── tests/
│   ├── web/
│   │   ├── src/
│   │   │   ├── app/              # (public)/, (owner)/, admin/
│   │   │   ├── components/
│   │   │   └── lib/
│   │   ├── public/
│   │   └── tests/e2e/            # Playwright
│   └── mobile/
│       ├── app/                  # (auth)/, (owner)/, (staff)/, (member)/, (seeker)/
│       ├── src/                  # components/, features/, api/, store/, offline/, i18n/, theme/
│       ├── assets/
│       ├── tests/                # unit/, maestro/
│       ├── app.config.ts
│       └── eas.json
├── packages/shared/src/          # types/, schemas/, constants/, money/, design-tokens/, locales/
├── infra/
│   ├── docker/                   # api.Dockerfile, web.Dockerfile, test.Dockerfile
│   ├── aws/                      # infrastructure definitions
│   └── load/                     # k6 scripts
├── scripts/                      # P0.sh … P6.sh, run-tests.sh
├── docs/                         # PDR, TDR, design plan, blueprint, TESTING_GUIDE.md, runbook.md
├── docker-compose.yml
├── docker-compose.test.yml
├── .env.example
├── .gitignore  .dockerignore  .editorconfig  .prettierrc  eslint.config.mjs
├── package.json
├── pnpm-workspace.yaml
├── pnpm-lock.yaml
├── tsconfig.base.json
└── README.md
```

## 2. Git + Docker Workflow
**Branches**
- `main` is always releasable and protected.
- One branch per phase from the latest `main`: `phase/p0-foundation`, `phase/p1-identity`, and so on.
- Optional short branches: `feature/p2-meal-skips`, merged into the phase branch. Urgent fixes: `hotfix/<name>` from `main`.

**Offline Docker testing**
- Images and packages are downloaded while building (network allowed).
- Tests then run on an internal Compose network with no internet, using real PostgreSQL and Valkey and fake providers.
```bash
docker compose -f docker-compose.test.yml build
docker compose -f docker-compose.test.yml run --rm tests
docker compose -f docker-compose.test.yml down -v
```
- Device tests (Maestro) and store builds run outside this suite.

**Commits**
1. Implement one feature with its tests.
2. Run lint, type check and the Docker tests.
3. Commit only when they pass, as `type(scope): summary`, for example `feat(meals): add skip with cutoff check`.
4. At phase end: full suite, pull request, review, merge, tag (`v0.1.0-p0`).

Never commit secrets. Each migration is committed with the code that needs it.

## 3. Milestone → Feature → Commit Map
P0–P6 follow PDR milestones M0–M6. Week numbers are for 2–3 developers.

### P0: Foundation and validation (weeks 1–2)
**Goal:** the empty system runs and tests in Docker; key assumptions are checked.
- Monorepo, linting, Compose files, CI, health endpoint, design tokens, app and web shells.
- Outside code: owner interviews, store accounts, Razorpay Route enquiry, WhatsApp and SMS (DLT) registration.

Commits: `chore(repo): set up monorepo` · `chore(docker): add dev and test compose` · `ci: add checks` · `feat(theme): add tokens and app shells`

### P1: Identity, business and members (weeks 3–5)
**Goal:** an owner signs up, adds a property and brings in members.
- OTP and password sign-in, sessions, roles, row-level security, audit log, consents, account deletion.
- Businesses, properties, invites, join requests, uploads, CSV import, admin verification.
- Screens: S01–S11, O01, O08–O11, O27–O28, O32–O33, M16, A01–A04, A10.

Commits: `feat(auth): …` · `feat(rbac): …` · `feat(businesses): …` · `feat(members): …` · `feat(imports): add csv import`

### P2: Mess operations (weeks 6–9)
**Goal:** the cook gets an accurate count every meal.
- Plans, subscriptions, menus, cutoffs, skips, extras, closures.
- Kitchen count, delivery with offline ticks, push, outbox and worker, tickets, notices.
- Screens: M01–M03, M10–M12, M21, O02–O07, O24–O26, A09.

Commits: `feat(meals): …` · `feat(delivery): …` · `feat(notifications): add outbox and push` · `feat(tickets): …`

### P3: Money (weeks 10–13)
**Goal:** correct monthly meal bills, collected and recorded.
- Ledger, billing engine (meals, skips, extras, adjustments), payments in three modes, webhooks, reminders, reconciliation, expenses, reports.
- Screens: M04–M09, O17–O23.
- Exit check: billing tests pass with at least 90% line coverage.

Commits: `feat(ledger): …` · `feat(billing): …` · `feat(payments): …` · `feat(reports): …`

### P4: PG operations (weeks 14–17)
**Goal:** run beds and produce one combined bill.
- Rooms, beds, stays, deposits, documents, utilities, check-out; rent and utility lines added to billing.
- Screens: M13–M15, M17, O12–O16.

Commits: `feat(stays): …` · `feat(billing): add rent and utility lines` · `feat(checkout): …`

### P5: Automation, subscriptions and pilot (weeks 18–21)
**Goal:** 5–10 owners use it for real.
- WhatsApp bot and quotas, photo OCR import, platform plans, trial, web checkout, suspension rules, Hindi review.
- TestFlight and Play testing; collect feedback.
- Screens: O34, A08, W04–W06.

Commits: `feat(whatsapp): …` · `feat(imports): add photo ocr` · `feat(subscriptions): …`

### P6: Growth and public release (weeks 22–26)
**Goal:** store approval and public launch in the pilot city.
- Listings, search, leads, reviews, referrals, spin, ads, public web pages.
- Load test, security review, backup restore drill, privacy and store declarations.
- Screens: F01–F06, M18–M20, O29–O31, O35, A05–A07, W01–W03, W07–W08.

Commits: `feat(discovery): …` · `feat(reviews): …` · `feat(referrals): …` · `feat(ads): …` · `chore(release): v1.0.0`

## Gaps to close
| Gap | Needed by |
|---|---|
| No TDR endpoint for admin-assisted phone number change | P1 |
| No endpoint to view or download member documents | P4 |
| Accepting a staff or member invite has no explicit endpoint | P1 |
| P1 collects UPI details before payments exist; store them, use from P3 | P1 |
| Owners' opening dues from import need the ledger; hold them until P3 | P3 |

The first three should be added to the TDR before their phase starts.
