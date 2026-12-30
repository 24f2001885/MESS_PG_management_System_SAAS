# dev.ps1 - Windows PowerShell shortcuts mirroring Makefile for MessMate
# Usage: .\dev.ps1 <task>   (run from src/)
param(
    [Parameter(Position = 0)]
    [string]$Task = "help"
)

$ErrorActionPreference = "Stop"
$RepoRoot = $PSScriptRoot
Push-Location $RepoRoot

function Invoke-Checked {
    param([scriptblock]$Command)
    & $Command
    if ($LASTEXITCODE -ne 0) {
        exit $LASTEXITCODE
    }
}

function Has-Cmd {
    param([string]$Name)
    return $null -ne (Get-Command $Name -ErrorAction SilentlyContinue)
}

function Run-Bash {
    param([string]$ScriptCmd)
    if (Has-Cmd "bash") {
        Invoke-Checked { bash -lc $ScriptCmd }
    } else {
        Write-Error "bash not found (install Git for Windows or WSL)."
        exit 1
    }
}

function Show-Help {
    @"
MessMate Windows shortcuts (.\dev.ps1 <task>):
  help       - List commands
  setup      - First-time setup (corepack, pnpm install, .env)
  up         - Start local stack (postgres, valkey, migrate, api, worker, web)
  down       - Stop local stack
  logs       - Follow API and worker logs
  migrate    - Apply database migrations
  seed       - Load demo data
  mobile     - Start Expo (Android + iOS app for all mess/PG ops)
  web        - Start Next.js (platform-only: admin, discovery, plans/legal)
  lint       - Check ESLint and Prettier
  format     - Auto-fix ESLint and Prettier
  fix        - Auto-fix lint, formatting, Prisma client, and shared build
  check-fix  - Check lint/format/typecheck; auto-fix safe issues, then re-check
  typecheck  - Run TypeScript checks across all workspaces (with Prisma generate)
  test       - Unit and API tests in offline Docker network
  api-test   - API smoke tests with Hurl (API must be running)
  e2e        - Platform web Playwright journeys (admin/discovery/pricing only)
  security   - Secret and vulnerability scans (runs installed tools)
  verify     - Full local gate (lint + typecheck + test + security)
  ci         - PR CI gate (lint + typecheck + test)
  status     - Show P0 branch, tooling and pending marker status
"@ | Write-Output
}

function Run-Lint {
    Invoke-Checked { pnpm eslint . --max-warnings=0 }
    Invoke-Checked { pnpm prettier --check . }
    if ((Has-Cmd "ruff") -and (git ls-files '*.py')) {
        Invoke-Checked { ruff check . }
        Invoke-Checked { ruff format --check . }
    }
}

function Run-Typecheck {
    Invoke-Checked { pnpm --filter @messmate/api db:generate }
    Invoke-Checked { pnpm typecheck }
}

function Run-Fix {
    Invoke-Checked { pnpm eslint . --fix }
    Invoke-Checked { pnpm prettier --write . }
    if ((Has-Cmd "ruff") -and (git ls-files '*.py')) {
        Invoke-Checked { ruff check --fix . }
        Invoke-Checked { ruff format . }
    }
    Invoke-Checked { pnpm --filter @messmate/api db:generate }
    Invoke-Checked { pnpm --filter @messmate/shared build }
}

function Run-CheckFix {
    $failed = $false
    Write-Output "==> Checking ESLint..."
    pnpm eslint . --max-warnings=0
    if ($LASTEXITCODE -ne 0) {
        Write-Output "==> Auto-fixing ESLint issues..."
        pnpm eslint . --fix | Out-Host
        pnpm eslint . --max-warnings=0
        if ($LASTEXITCODE -ne 0) { $failed = $true }
    }

    Write-Output "==> Checking Prettier formatting..."
    pnpm prettier --check .
    if ($LASTEXITCODE -ne 0) {
        Write-Output "==> Auto-formatting with Prettier..."
        pnpm prettier --write .
        if ($LASTEXITCODE -ne 0) { $failed = $true }
    }

    Write-Output "==> Checking TypeScript (typecheck)..."
    pnpm typecheck
    if ($LASTEXITCODE -ne 0) {
        Write-Output "==> Regenerating Prisma client & rebuilding @messmate/shared, then re-checking..."
        pnpm --filter @messmate/api db:generate | Out-Host
        pnpm --filter @messmate/shared build | Out-Host
        pnpm typecheck
        if ($LASTEXITCODE -ne 0) { $failed = $true }
    }

    if ($failed) {
        Write-Output "`nRemaining errors above require manual fixes."
        exit 1
    }
    Write-Output "All checks passed."
}

function Run-Test {
    $rc = 0
    try {
        docker compose -f docker-compose.test.yml build
        if ($LASTEXITCODE -ne 0) { $rc = $LASTEXITCODE; return }
        docker compose -f docker-compose.test.yml run --rm tests
        $rc = $LASTEXITCODE
    } finally {
        docker compose -f docker-compose.test.yml down -v | Out-Null
    }
    if ($rc -ne 0) { exit $rc }
}

function Run-Security {
    if (Has-Cmd "gitleaks") {
        Invoke-Checked { gitleaks dir . --no-banner }
    } else { Write-Output "SKIP: gitleaks not installed" }

    if ((Has-Cmd "hadolint") -and (Test-Path "infra/docker")) {
        $dockerfiles = Get-ChildItem "infra/docker" -Filter "*.Dockerfile" -Recurse | Select-Object -ExpandProperty FullName
        if ($dockerfiles) { Invoke-Checked { hadolint @dockerfiles } }
    } else { Write-Output "SKIP: hadolint not installed or no Dockerfiles" }

    if ((Has-Cmd "actionlint") -and (Test-Path ".github/workflows")) {
        Invoke-Checked { actionlint }
    } else { Write-Output "SKIP: actionlint not installed or no workflows" }

    if (Has-Cmd "trivy") {
        if (Test-Path "pnpm-lock.yaml") {
            Invoke-Checked { trivy fs --scanners vuln --severity HIGH,CRITICAL --timeout 2m --exit-code 0 pnpm-lock.yaml }
        }
        if (Test-Path "infra/docker") {
            Invoke-Checked { trivy config --severity HIGH,CRITICAL --timeout 2m --exit-code 0 infra/docker }
        }
    } else { Write-Output "SKIP: trivy not installed" }
}

try {
    switch ($Task.ToLowerInvariant()) {
        "help"      { Show-Help }
        "setup"     {
            Invoke-Checked { corepack enable }
            Invoke-Checked { pnpm install --frozen-lockfile }
            if (-not (Test-Path ".env") -and (Test-Path ".env.example")) {
                Copy-Item ".env.example" ".env"
            }
        }
        "up"        {
            Invoke-Checked { docker compose up -d --wait postgres valkey }
            Invoke-Checked { pnpm db:migrate }
            Invoke-Checked { docker compose up -d api worker web }
        }
        "down"      { Invoke-Checked { docker compose down } }
        "logs"      { Invoke-Checked { docker compose logs -f api worker } }
        "migrate"   { Invoke-Checked { pnpm db:migrate } }
        "seed"      { Invoke-Checked { pnpm db:seed } }
        "mobile"    { Invoke-Checked { pnpm --filter mobile start } }
        "web"       { Invoke-Checked { pnpm --filter web dev } }
        "lint"      { Run-Lint }
        "format"    {
            Invoke-Checked { pnpm eslint . --fix }
            Invoke-Checked { pnpm prettier --write . }
            if ((Has-Cmd "ruff") -and (git ls-files '*.py')) {
                Invoke-Checked { ruff check --fix . }
                Invoke-Checked { ruff format . }
            }
        }
        "fix"       { Run-Fix }
        "check-fix" { Run-CheckFix }
        "typecheck" { Run-Typecheck }
        "test"      { Run-Test }
        "api-test"  {
            if (Has-Cmd "hurl") {
                $hurls = Get-ChildItem "apps/api/tests/hurl" -Filter "*.hurl" -ErrorAction SilentlyContinue | Select-Object -ExpandProperty FullName
                if ($hurls) { Invoke-Checked { hurl --variable base_url=http://localhost:4000 @hurls } }
                else { Write-Output "SKIP: no .hurl files found" }
            } else { Write-Output "SKIP: hurl not installed" }
        }
        "e2e"       { Invoke-Checked { pnpm test:e2e } }
        "security"  { Run-Security }
        "verify"    { Run-Lint; Run-Typecheck; Run-Test; Run-Security }
        "ci"        { Run-Lint; Run-Typecheck; Run-Test }
        "status"    { Run-Bash "bash scripts/P0.sh status" }
        default     {
            Write-Error "Unknown task: '$Task'. Run '.\dev.ps1 help' to list commands."
            exit 2
        }
    }
} finally {
    Pop-Location
}
