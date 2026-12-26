# syntax=docker/dockerfile:1.7
FROM node:24-slim AS base
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
# hadolint ignore=DL3008
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && corepack enable \
    && corepack prepare pnpm@10.12.1 --activate
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/worker/package.json apps/worker/
RUN pnpm install --frozen-lockfile --filter @messmate/shared... --filter @messmate/api... --filter @messmate/worker...

FROM deps AS build
COPY packages/shared packages/shared
COPY apps/api apps/api
COPY apps/worker apps/worker
RUN pnpm --filter @messmate/shared build \
    && pnpm --filter @messmate/api build \
    && pnpm --filter @messmate/worker build

FROM base AS runtime
ENV NODE_ENV=production
RUN groupadd --system --gid 1001 nodejs \
    && useradd --system --uid 1001 --gid nodejs messmate
COPY --from=build --chown=messmate:nodejs /app/node_modules ./node_modules
COPY --from=build --chown=messmate:nodejs /app/package.json ./package.json
COPY --from=build --chown=messmate:nodejs /app/packages/shared ./packages/shared
COPY --from=build --chown=messmate:nodejs /app/apps/api/package.json ./apps/api/package.json
COPY --from=build --chown=messmate:nodejs /app/apps/api/node_modules ./apps/api/node_modules
COPY --from=build --chown=messmate:nodejs /app/apps/api/dist ./apps/api/dist
COPY --from=build --chown=messmate:nodejs /app/apps/api/prisma ./apps/api/prisma
COPY --from=build --chown=messmate:nodejs /app/apps/worker/package.json ./apps/worker/package.json
COPY --from=build --chown=messmate:nodejs /app/apps/worker/node_modules ./apps/worker/node_modules
COPY --from=build --chown=messmate:nodejs /app/apps/worker/dist ./apps/worker/dist
USER 1001:1001
EXPOSE 4000
CMD ["node", "apps/api/dist/main.js"]
