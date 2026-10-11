# =============================================================
#  Vedora backend — production Dockerfile (monorepo-aware)
#  Build context = repo root. We use npm workspaces so dependencies
#  live in the root package-lock.json; this Dockerfile copies that
#  lock + the server workspace manifest, then `npm ci --workspace=...`
#  installs only the backend's deps.
# =============================================================

# ----- stage 1: install deps (cached) -----
FROM node:22-alpine AS deps
WORKDIR /repo
COPY package.json package-lock.json ./
# Root postinstall is `node scripts/sync-env.cjs` — a dev-only helper that
# copies the root .env into each workspace. It exits 0 when no .env exists,
# which is exactly the case in CI. Copy it so npm can run the hook.
COPY scripts/sync-env.cjs ./scripts/sync-env.cjs
COPY server/package.json ./server/
RUN npm ci --workspace=mathema-backend --include-workspace-root=false --include=dev

# ----- stage 2: build (TypeScript + Prisma client) -----
FROM node:22-alpine AS build
WORKDIR /repo
RUN apk add --no-cache openssl libssl3
# Keep both hoisted and workspace-local dependencies. npm can install a
# version inside the workspace when it differs from another locked dependency.
COPY --from=deps /repo/node_modules ./node_modules
COPY --from=deps /repo/server/node_modules ./server/node_modules
COPY package.json package-lock.json ./
COPY server ./server
COPY scripts/ncert-pdf-extract/output/from_mmd ./scripts/ncert-pdf-extract/output/from_mmd
COPY scripts/ncert-pdf-extract/output/from_ocr ./scripts/ncert-pdf-extract/output/from_ocr
WORKDIR /repo/server
RUN npx prisma generate && npm run build
# drop dev deps from the runtime tree
WORKDIR /repo
RUN npm prune --omit=dev --workspace=mathema-backend --include-workspace-root=false

# ----- stage 3: runtime -----
FROM node:22-alpine
LABEL org.opencontainers.image.title="edvera-backend"

# Prisma's prebuilt engines link against OpenSSL at runtime. Alpine 3.17+ ships
# OpenSSL 3.x, and we tell schema.prisma to use the matching engine target —
# but we still need the openssl library itself installed in the runtime image.
RUN apk add --no-cache curl tini openssl libssl3 \
 && addgroup -S app && adduser -S app -G app

WORKDIR /app/server
ENV NODE_ENV=production \
    PORT=4000 \
    NODE_OPTIONS="--enable-source-maps" \
    UV_THREADPOOL_SIZE=16

RUN mkdir -p /app/server/uploads \
 && chown -R app:app /app

# Preserve workspace resolution: local dependencies first, then hoisted ones.
COPY --from=build --chown=app:app /repo/server/dist          ./dist
COPY --from=build --chown=app:app /repo/node_modules         /app/node_modules
COPY --from=build --chown=app:app /repo/server/node_modules  ./node_modules
COPY --from=build --chown=app:app /repo/server/prisma        ./prisma
COPY --from=build --chown=app:app /repo/server/package.json  ./
COPY --from=build --chown=app:app /repo/server/src/common/curriculum/concept-content ./src/common/curriculum/concept-content
COPY --from=build --chown=app:app /repo/scripts/ncert-pdf-extract/output/from_mmd ./scripts/ncert-pdf-extract/output/from_mmd
COPY --from=build --chown=app:app /repo/scripts/ncert-pdf-extract/output/from_ocr ./scripts/ncert-pdf-extract/output/from_ocr

USER app
EXPOSE 4000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD curl -fsS http://localhost:4000/api/v1/health/live || exit 1

ENTRYPOINT ["/sbin/tini", "--"]
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/src/main.js"]
