# MessMate Dev Tools Command Guide

Quick reference for every tool used in `src/` and `scripts/P0.sh`.

> Run repo commands inside `src/` (`cd src`). On Windows, run `make` and `.sh` commands in **WSL** or **Git Bash**.
> Stack: **Node.js 24 LTS · TypeScript 5 (`strict`) · `pnpm` monorepo · NestJS + Prisma · PostgreSQL 17 + PostGIS · Valkey 8 / BullMQ · Next.js (platform-only web) · React Native / Expo (all mess & PG ops)**.

---

## 1. Shortcuts (`make` & Windows `dev.ps1`)

| Task                  | Linux / Mac / Git Bash / WSL | Windows PowerShell    | Notes                                                                           |
| --------------------- | ---------------------------- | --------------------- | ------------------------------------------------------------------------------- |
| List all shortcuts    | `make help`                  | `.\dev.ps1 help`      | Reads `##` comments / built-in list                                             |
| First-time setup      | `make setup`                 | `.\dev.ps1 setup`     | `corepack enable`, `pnpm install --frozen-lockfile`, creates `.env`             |
| Start local stack     | `make up`                    | `.\dev.ps1 up`        | Starts `postgres` + `valkey`, runs `migrate`, starts `api`, `worker`, `web`     |
| Stop local stack      | `make down`                  | `.\dev.ps1 down`      | `docker compose down`                                                           |
| Follow backend logs   | `make logs`                  | `.\dev.ps1 logs`      | `docker compose logs -f api worker`                                             |
| Apply DB migrations   | `make migrate`               | `.\dev.ps1 migrate`   | `pnpm db:migrate`                                                               |
| Load demo data        | `make seed`                  | `.\dev.ps1 seed`      | `pnpm db:seed`                                                                  |
| Start mobile app      | `make mobile`                | `.\dev.ps1 mobile`    | `pnpm --filter mobile start` (Android + iOS; all mess/PG ops)                   |
| Start platform web    | `make web`                   | `.\dev.ps1 web`       | `pnpm --filter web dev` (Admin, read-only Discovery, Plans & Legal only)        |
| Lint & format check   | `make lint`                  | `.\dev.ps1 lint`      | ESLint (`--max-warnings=0`), Prettier check, optional Ruff if `.py` exists      |
| Auto-fix style        | `make format`                | `.\dev.ps1 format`    | ESLint `--fix`, Prettier `--write`, optional Ruff if `.py` exists               |
| Type check            | `make typecheck`             | `.\dev.ps1 typecheck` | `pnpm -r typecheck` (`tsc --noEmit` across workspaces)                          |
| Offline Docker tests  | `make test`                  | `.\dev.ps1 test`      | Builds & runs `docker-compose.test.yml` (`tests`), cleans volumes               |
| API smoke tests       | `make api-test`              | `.\dev.ps1 api-test`  | Runs Hurl on `apps/api/tests/hurl/*.hurl` against `:4000` (if `hurl` installed) |
| Platform web E2E      | `make e2e`                   | `.\dev.ps1 e2e`       | `pnpm test:e2e` (Playwright — Admin, Discovery, Pricing & Legal only)           |
| Security & infra scan | `make security`              | `.\dev.ps1 security`  | Runs `gitleaks`, `hadolint`, `actionlint`, `trivy` (skips missing tools)        |
| Full local gate       | `make verify`                | `.\dev.ps1 verify`    | `lint` + `typecheck` + `test` + `security`                                      |
| PR CI gate            | `make ci`                    | `.\dev.ps1 ci`        | `lint` + `typecheck` + `test`                                                   |
| Repo & tools status   | `make status`                | `.\dev.ps1 status`    | Calls `bash scripts/P0.sh status`                                               |

> Targets that invoke `pnpm`, `docker-compose.yml`, or `docker-compose.test.yml` become runnable once the P0 slice files are implemented and installed.

---

## 2. Linting, Formatting, Security & Pre-commit

Planned configs (seeded by `scripts/P0.sh`): `tsconfig.base.json`, `eslint.config.mjs`, `.prettierrc`, `.editorconfig`, `.gitattributes`, `.pre-commit-config.yaml`.

| Tool                     | Command                                                         | Purpose                                                                               |
| ------------------------ | --------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| **ESLint** (check)       | `pnpm eslint . --max-warnings=0`                                | Blocks warnings; enforces TDR `snake_case` vars/funcs & `PascalCase` types/components |
| **ESLint** (fix)         | `pnpm eslint . --fix`                                           | Auto-fix lint issues                                                                  |
| **Prettier** (check)     | `pnpm prettier --check .`                                       | Verify formatting (`singleQuote`, `trailingComma: all`, `lf`)                         |
| **Prettier** (fix)       | `pnpm prettier --write .`                                       | Auto-format files                                                                     |
| **TypeScript**           | `pnpm -r typecheck`                                             | Strict type check across `api`, `worker`, `web`, `mobile`, `shared`                   |
| **Ruff** (optional)      | `ruff check . && ruff format --check .`                         | Only runs when `.py` files exist in git                                               |
| **pre-commit** (install) | `pre-commit install`                                            | Auto-run checks on `git commit`                                                       |
| **pre-commit** (all)     | `pre-commit run --all-files`                                    | Run all configured hooks manually                                                     |
| **gitleaks**             | `gitleaks dir . --no-banner`                                    | Scan working tree for leaked secrets/keys                                             |
| **hadolint**             | `hadolint infra/docker/*.Dockerfile`                            | Lint Dockerfiles                                                                      |
| **actionlint**           | `actionlint`                                                    | Validate `.github/workflows/*.yml`                                                    |
| **trivy**                | `trivy fs --scanners vuln,misconfig --severity HIGH,CRITICAL .` | Dependency vulnerability & misconfig scan                                             |

---

## 3. Testing (`Jest`, `Supertest`, `Hurl`, `Playwright`, `Maestro`, `k6`)

| Task                          | Command                                                                                                                                                            |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Offline Docker suite          | `make test`                                                                                                                                                        |
| Offline Docker (manual)       | `docker compose -f docker-compose.test.yml build && docker compose -f docker-compose.test.yml run --rm tests && docker compose -f docker-compose.test.yml down -v` |
| API unit/integration tests    | `pnpm --filter @messmate/api test`                                                                                                                                 |
| API single test file          | `pnpm --filter @messmate/api test -- tests/health.spec.ts`                                                                                                         |
| API smoke test (Hurl)         | `make api-test` _(or `hurl --verbose --variable base_url=http://localhost:4000 apps/api/tests/hurl/health.hurl`)_                                                  |
| Platform web E2E (Playwright) | `make e2e` _(stack must be running on `:3000`)_                                                                                                                    |
| Mobile tests (Jest + RNTL)    | `pnpm --filter mobile test`                                                                                                                                        |
| Mobile device flow (Maestro)  | `maestro test apps/mobile/tests/maestro/launch.yaml` _(emulator, outside Docker)_                                                                                  |
| Load tests (k6, P6)           | `k6 run infra/load/<script>.js`                                                                                                                                    |
| Coverage targets (TDR §10)    | **90%** line coverage on billing engine · **75%** overall                                                                                                          |

---

## 4. Docker Compose & Database (PostgreSQL 17 + PostGIS, Valkey 8, Prisma)

| Task                        | Command                                                                                                                       |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Validate compose config     | `docker compose config -q`                                                                                                    |
| Start dev stack             | `make up` (`postgres`, `valkey`, migrate, `api`, `worker`, `web`)                                                             |
| Stop dev stack              | `make down`                                                                                                                   |
| Follow API & worker logs    | `make logs`                                                                                                                   |
| Check API health            | `curl http://localhost:4000/api/v1/health`                                                                                    |
| Check platform web          | `curl -I http://localhost:3000`                                                                                               |
| Validate Prisma schema      | `pnpm --filter @messmate/api exec prisma validate`                                                                            |
| Generate Prisma client      | `pnpm db:generate`                                                                                                            |
| Apply migrations            | `make migrate` _(or `pnpm --filter @messmate/api exec prisma migrate deploy`)_                                                |
| Seed database               | `make seed` _(or `pnpm --filter @messmate/api db:seed` — non-prod demo admins `+916394843151`, `+917987491495` / `demo@123`)_ |
| Open Postgres shell         | `docker compose exec postgres psql -U messmate -d messmate`                                                                   |
| Open Valkey shell           | `docker compose exec valkey valkey-cli ping`                                                                                  |
| Simulate DB down (P0 check) | `docker compose stop postgres` _(confirm `/api/v1/health` returns `503`)_                                                     |

---

## 5. Phase Workflow Script (`scripts/P0.sh`)

Run from `src/` (interactive dropdown menu or direct CLI commands):

```bash
# Interactive menu (loops continuously)
bash scripts/P0.sh

# Direct CLI commands
bash scripts/P0.sh init                              # One-time .gitignore, .gitattributes, .editorconfig
bash scripts/P0.sh abhishek                          # Switch/seed p0_abhishek (monorepo, api, worker, DB, Docker)
bash scripts/P0.sh harshlata                         # Switch/seed p0_harshlata (mobile, platform web, tokens, CI)
bash scripts/P0.sh test                              # Full quality, security & offline Docker test pipeline
bash scripts/P0.sh test --skip-docker                # Fast local check without Docker builds
bash scripts/P0.sh submit "feat(scope): summary"     # Gate, validate commit, rebase, push branch to GitHub
bash scripts/P0.sh integrate                         # Fetch & merge main + both slices into p0, test & prompt PR
bash scripts/P0.sh integrate --push                  # Same as above, auto-push p0 to origin
bash scripts/P0.sh status                            # Branch refs, SEED_PENDING count, dev tools & CI runs
```

**What `submit` guards automatically:**

- Blocks direct submission to `main`.
- Blocks sensitive files (`.env`, `*.pem`, `*.key`, `*.keystore`, `*.p8`, `google-services.json`, etc.).
- Checks for leftover `SEED_PENDING` markers (excluding `scripts/` and `plandoc/`).
- Runs `test` before committing/pushing.
- Enforces Conventional Commits (`type(scope): summary`), rebases onto `origin/<branch>`, pushes to GitHub, and prints CI status if `gh` is logged in.

**What `integrate` does automatically:**

- Fetches `--prune origin`, verifies `origin/main`, `origin/p0_abhishek`, and `origin/p0_harshlata` exist.
- Switches to/fast-forwards `p0`, merges all three with `--no-ff --no-edit` (stops with clear instructions on conflict).
- Runs `SEED_PENDING` check + full test pipeline on the merged branch.
- Prints the P0 exit checklist, pushes `p0`, and offers `gh pr create` (or prints the GitHub compare URL).

---

## 6. Git, GitHub CLI (`gh`) & CI

```bash
git status -sb                                # Branch & working tree state
git log --oneline -n 5                        # Last 5 commits
git tag -l                                    # List phase/release tags (v0.1.0-p0 -> v1.0.0)
gh run list --limit 5                         # Recent GitHub Actions runs
gh pr create --base main --head p0            # Open integration PR
```

- **Branches:** `main` (protected) ← `p0` (integration PR) ← `p0_abhishek` & `p0_harshlata` (slice branches). Same pattern for `p1`–`p6`.
- **CI (`.github/workflows/ci.yml`):** runs on pushes to `p0*` branches and PRs to `main` — `lint-and-typecheck`, offline `docker-tests`, `security` (`gitleaks`), and `infra` (`hadolint` + `actionlint`).
- **Scope reminder:** `apps/mobile` holds **all** mess & PG work (no owner subscription buy button inside the app); `apps/web` holds **only** Platform Admin, public read-only Discovery, owner subscription checkout & legal pages.
- **Windows Git tip:** if default `git` on `PATH` resolves to `MinGit` and hangs on `git push` (`-c: applet not found`), use full Git:
  ```powershell
  & "C:\Users\ACER\AppData\Local\Programs\Git\cmd\git.exe" push origin main
  ```

---

## 7. Quick Tool Check

Run `make status` (or `bash scripts/P0.sh status`) to see which tools are installed in your environment:

- **Core (required):** `git`, `node` (24 LTS), `pnpm` (`corepack enable`), `docker`
- **Recommended SWE tools (auto-run when installed):** `gh`, `pre-commit`, `gitleaks`, `hadolint`, `actionlint`, `trivy`, `hurl`, `k6`, `maestro`
