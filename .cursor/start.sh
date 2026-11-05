#!/usr/bin/env bash
# Cloud Agent start: per-boot reconciliation. Must be idempotent and return
# (the dev servers themselves run as a `terminals` entry, not here).
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"

# The Postgres unix socket dir lives on tmpfs (/run) and is reset each boot.
sudo install -d -o "$(id -un)" -g "$(id -gn)" /var/run/postgresql

# Start (or no-op if already running) the local Postgres cluster.
npm run db:up

# Ensure the dev role can create the pgvector extension (idempotent) and that
# the schema is current. `migrate deploy` is a no-op when nothing is pending.
psql -h 127.0.0.1 -p 5432 -U postgres -d postgres -v ON_ERROR_STOP=1 \
  -c "ALTER ROLE mathema WITH SUPERUSER;" || true
npm -w server exec -- prisma migrate deploy

# Seed only when the database has no users (e.g. a fresh cluster that was not
# captured in the build). Idempotent seeds already ran during install.
USER_COUNT="$(PGPASSWORD=mathema psql -h 127.0.0.1 -p 5432 -U mathema -d mathema -tAc 'SELECT count(*) FROM "User";' 2>/dev/null | tr -d '[:space:]' || echo 0)"
if [ "${USER_COUNT:-0}" -lt 1 ]; then
  echo "[start] empty database detected — seeding dev data"
  npm run db:seed-dev
fi

echo "[start] postgres ready on 127.0.0.1:5432"
