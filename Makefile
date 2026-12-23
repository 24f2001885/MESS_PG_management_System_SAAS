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
	./scripts/run-tests.sh

e2e:        ## Web journeys (stack must be running)
	pnpm test:e2e

ci: lint typecheck test ## Everything a pull request must pass
