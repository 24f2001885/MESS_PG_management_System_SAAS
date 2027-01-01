# syntax=docker/dockerfile:1.7
FROM node:24-slim AS test
ENV PNPM_HOME="/pnpm"
ENV COREPACK_HOME="/pnpm/corepack"
ENV PATH="$PNPM_HOME:$PATH"
# hadolint ignore=DL3008
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && mkdir -p /pnpm/corepack /app \
    && corepack enable \
    && corepack prepare pnpm@10.12.1 --activate \
    && groupadd --system --gid 1001 nodejs \
    && useradd --system --uid 1001 --gid nodejs --create-home messmate \
    && chown -R 1001:1001 /app /pnpm
WORKDIR /app

COPY --chown=1001:1001 package.json pnpm-workspace.yaml pnpm-lock.yaml tsconfig.base.json ./
COPY --chown=1001:1001 packages/shared/package.json packages/shared/
COPY --chown=1001:1001 apps/api/package.json apps/api/
COPY --chown=1001:1001 apps/worker/package.json apps/worker/
USER 1001:1001
RUN pnpm install --frozen-lockfile --filter @messmate/shared... --filter @messmate/api... --filter @messmate/worker...

COPY --chown=1001:1001 packages/shared packages/shared
COPY --chown=1001:1001 apps/api apps/api
COPY --chown=1001:1001 apps/worker apps/worker

RUN pnpm --filter @messmate/shared build \
    && pnpm --filter @messmate/api db:generate \
    && pnpm --filter @messmate/worker build

CMD ["sh", "-c", "pnpm --filter @messmate/api db:validate && pnpm --filter @messmate/api db:migrate && pnpm --filter @messmate/shared test && pnpm --filter @messmate/shared typecheck && pnpm --filter @messmate/api typecheck && pnpm --filter @messmate/worker typecheck && pnpm --filter @messmate/api test:cov"]
