#!/usr/bin/env bash
# Cloud Agent install: idempotent, durable setup for the Vedora (Matheo) monorepo.
# Runs after the repository is checked out. Safe to run repeatedly.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"

echo "[install] repo root: $REPO_ROOT"

# 1) System packages: PostgreSQL 16 + pgvector (migrations create the `vector`
#    extension). Guarded so re-runs are fast.
export DEBIAN_FRONTEND=noninteractive
if ! dpkg -s postgresql-16 >/dev/null 2>&1 || ! dpkg -s postgresql-16-pgvector >/dev/null 2>&1; then
  echo "[install] installing PostgreSQL 16 + pgvector"
  sudo apt-get update -y
  sudo apt-get install -y postgresql-16 postgresql-16-pgvector postgresql-client-16
else
  echo "[install] PostgreSQL 16 + pgvector already present"
fi

# 2) Expose the PG16 binaries on PATH so the repo's scripts/dev-infra.cjs local
#    fallback (initdb/pg_ctl/psql) resolves them via `which` without PG_BIN_DIR.
sudo ln -sf \
  /usr/lib/postgresql/16/bin/pg_ctl \
  /usr/lib/postgresql/16/bin/initdb \
  /usr/lib/postgresql/16/bin/psql \
  /usr/lib/postgresql/16/bin/createdb \
  /usr/lib/postgresql/16/bin/pg_isready \
  /usr/local/bin/

# 3) Node dependencies for both workspaces (server + app).
npm install

# 4) Root .env (both workspaces read a copy of it). REDIS_MOCK=true and
#    LLM_ANALYSIS_ENABLED=false in .env.example keep the core flow runnable
#    without Redis or any AI/LLM secrets.
if [ ! -f .env ]; then
  cp .env.example .env
  echo "[install] created .env from .env.example"
fi
node scripts/sync-env.cjs

# 5) Prisma client. The committed generated client can be stale on a fresh
#    clone (mtime heuristic skips regeneration), so force a regenerate.
npm -w server exec -- prisma generate

# 6) Local Postgres cluster + schema + seed data. The data dir lives under the
#    repo (.local/postgres) and is captured in the environment build snapshot.
sudo install -d -o "$(id -un)" -g "$(id -gn)" /var/run/postgresql
npm run db:up
# CREATE EXTENSION vector requires superuser; grant it to the dev role (idempotent).
psql -h 127.0.0.1 -p 5432 -U postgres -d postgres -v ON_ERROR_STOP=1 \
  -c "ALTER ROLE mathema WITH SUPERUSER;"
npm run db:migrate
npm run db:seed-dev

echo "[install] done"
