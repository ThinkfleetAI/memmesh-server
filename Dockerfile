# Dockerfile — memory.thinkfleet.ai
#
# Two-target build:
#   - frontend  nginx serving the React SPA (packages/react-ui dist)
#   - backend   Node 22 running server-api (Fastify shell)
#
# Build like:
#   docker build -t memory-thinkfleet-frontend:dev --target frontend .
#   docker build -t memory-thinkfleet-backend:dev  --target backend  .
#
# memory-retrieve (the Rust hot path) ships from Dockerfile.memory-retrieve.

# ── Stage 0: base ──────────────────────────────────────────────────
FROM node:22.23.4-bookworm-slim AS base

ENV LANG=en_US.UTF-8 LANGUAGE=en_US:en LC_ALL=en_US.UTF-8

RUN --mount=type=cache,target=/var/cache/apt,sharing=locked \
    --mount=type=cache,target=/var/lib/apt,sharing=locked \
    apt-get update && apt-get install -y --no-install-recommends \
        python3 python-is-python3 g++ build-essential \
        ca-certificates curl unzip \
        locales locales-all \
    && yarn config set python /usr/bin/python3

# redis-memory-server is a TEST-only dependency. Its postinstall compiles Redis
# modules (redisbloom/redisearch/rejson/redistimeseries) via RedisLabs' readies
# build system, which flaked the image build on any bun-cache miss ("Cannot find
# python3 interpreter", Error 127/2). The production image never runs tests, so
# skip the download/build entirely — the binary is fetched lazily at test time.
ENV REDISMS_DISABLE_POSTINSTALL=1

# bun for workspace install + turbo.
RUN export ARCH=$(uname -m) && \
    if [ "$ARCH" = "x86_64" ]; then \
      curl -fSL https://github.com/oven-sh/bun/releases/download/bun-v1.4.4/bun-linux-x64.zip -o bun.zip; \
    elif [ "$ARCH" = "aarch64" ]; then \
      curl -fSL https://github.com/oven-sh/bun/releases/download/bun-v1.4.4/bun-linux-aarch64.zip -o bun.zip; \
    fi && \
    unzip bun.zip && mv bun-*/bun /usr/local/bin/bun && \
    chmod +x /usr/local/bin/bun && rm -rf bun.zip bun-*

# ── Stage 1: build ─────────────────────────────────────────────────
FROM base AS build

WORKDIR /usr/src/app

# Lockfile + manifests first for layer caching.
COPY package.json bun.lock ./
COPY packages/shared/package.json                ./packages/shared/
COPY packages/ui-shared/package.json             ./packages/ui-shared/
COPY packages/react-ui/package.json              ./packages/react-ui/
COPY packages/server/api/package.json            ./packages/server/api/
COPY packages/server/shared/package.json         ./packages/server/shared/
COPY packages/server/billing-client/package.json ./packages/server/billing-client/
# Flow canvas (restored) workspaces — must be present for `bun install` to resolve them
COPY packages/engine/package.json                ./packages/engine/
COPY packages/pieces/framework/package.json      ./packages/pieces/framework/
COPY packages/pieces/common/package.json         ./packages/pieces/common/
COPY packages/pieces/community/memmesh/package.json ./packages/pieces/community/memmesh/
COPY packages/server/worker/package.json         ./packages/server/worker/

RUN --mount=type=cache,target=/root/.bun/install/cache \
    bun install

# Source.
COPY . .

# Build server-api (compiles shared + server-shared in the dep chain)
# and react-ui (vite production bundle). The memmesh dev-piece is a
# dynamically-loaded leaf (nobody imports it — it's read from dist at boot via
# AP_DEV_PIECES), so it isn't in server-api's dep graph; build it explicitly so
# packages/pieces/community/memmesh/dist exists to be copied into the runtime.
RUN npx turbo run build --filter=server-api --filter=react-ui --filter=@activepieces/piece-memmesh

# ── Target: frontend ──────────────────────────────────────────────
FROM nginx:stable-alpine AS frontend

RUN apk add --no-cache gettext

COPY nginx.frontend.conf.template /etc/nginx/nginx.conf.template
COPY docker-entrypoint-frontend.sh /docker-entrypoint.sh
RUN chmod +x /docker-entrypoint.sh

COPY --from=build /usr/src/app/dist/packages/react-ui /usr/share/nginx/html/

LABEL service=memory-thinkfleet-frontend
EXPOSE 80

ENTRYPOINT ["/docker-entrypoint.sh"]

# ── Target: backend ───────────────────────────────────────────────
FROM base AS backend

WORKDIR /usr/src/app

COPY --from=build /usr/src/app/package.json ./
COPY --from=build /usr/src/app/bun.lock ./
COPY --from=build /usr/src/app/packages ./packages
COPY --from=build /usr/src/app/dist ./dist

RUN --mount=type=cache,target=/root/.bun/install/cache \
    bun install --production

LABEL service=memory-thinkfleet-backend

# server-api expects MEMORY_GRPC_URL + AP_DB_TYPE=POSTGRES + AP_POSTGRES_*
# env vars set by the orchestrator. Boots on port 3000.
EXPOSE 3000

# tsc output lands at packages/server/api/dist/src/main.js (rootDir ".",
# outDir "./dist" with src/main.ts as the entry).
ENTRYPOINT ["node", "--enable-source-maps", "packages/server/api/dist/src/main.js"]
