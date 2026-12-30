# syntax=docker/dockerfile:1.7
# Platform-only Next.js web image (Admin, read-only Discovery, Owner Plans & Legal).
# Zero mess/PG operational screens; API_URL is read at runtime (not baked at build time).
FROM node:24-slim AS base
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable && corepack prepare pnpm@10.12.1 --activate
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/web/package.json apps/web/
RUN pnpm install --frozen-lockfile --filter @messmate/shared... --filter @messmate/web...

FROM deps AS build
COPY packages/shared packages/shared
COPY apps/web apps/web
RUN mkdir -p apps/web/public \
    && pnpm --filter @messmate/shared build \
    && pnpm --filter @messmate/web build

FROM node:24-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
RUN groupadd --system --gid 1001 nodejs \
    && useradd --system --uid 1001 --gid nodejs messmate
COPY --from=build --chown=1001:1001 /app/apps/web/.next/standalone ./
COPY --from=build --chown=1001:1001 /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=build --chown=1001:1001 /app/apps/web/public ./apps/web/public
USER 1001:1001
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
