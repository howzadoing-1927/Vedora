#!/usr/bin/env bash
# Ready-to-run local k6 classroom load (10 VUs).
# Usage (from repo root):
#   export ASSIGNMENT_ID='paste-uuid-here'   # required after UI publish
#   bash scripts/loadtest/run-local-k6.sh
#
# Optional:
#   SOLUTION_A / SOLUTION_B  — default fixtures/solution-*.pdf
#   VUS / HOLD / RAMP / GRADING_TIMEOUT_SEC

set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$DIR"

BASE_URL="${BASE_URL:-http://localhost:4000/api/v1}"
CLASS_ID="${CLASS_ID:-loadtest-class-50}"
ASSIGNMENT_ID="${ASSIGNMENT_ID:-}"

if [[ -z "$ASSIGNMENT_ID" || "$ASSIGNMENT_ID" == "paste-uuid-here" ]]; then
  echo "ERROR: set ASSIGNMENT_ID to the UUID from the teacher grading URL after Upload-my-own publish."
  echo "  export ASSIGNMENT_ID='...'"
  echo "  bash scripts/loadtest/run-local-k6.sh"
  exit 1
fi

if [[ ! -f tokens.json ]]; then
  echo "ERROR: missing tokens.json — run: BASE_URL=$BASE_URL npm run loadtest:prefetch"
  exit 1
fi

K6_BIN="${K6_BIN:-k6}"
command -v "$K6_BIN" >/dev/null || { echo "ERROR: k6 not on PATH"; exit 1; }

SOLUTION_A="${SOLUTION_A:-fixtures/solution-a.pdf}"
SOLUTION_B="${SOLUTION_B:-fixtures/solution-b.pdf}"
VUS="${VUS:-10}"
RAMP="${RAMP:-1m}"
HOLD="${HOLD:-15m}"
GRADING_TIMEOUT_SEC="${GRADING_TIMEOUT_SEC:-900}"
SUBMIT_STAGGER_SEC="${SUBMIT_STAGGER_SEC:-20}"

mkdir -p "$ROOT/artifacts/load-tests"
OUT="$ROOT/artifacts/load-tests/local-p${VUS}-$(date -u +%Y%m%dT%H%M%SZ).json"

echo "Running local k6: BASE_URL=$BASE_URL CLASS_ID=$CLASS_ID ASSIGNMENT_ID=$ASSIGNMENT_ID VUS=$VUS"
exec "$K6_BIN" run \
  -e "BASE_URL=$BASE_URL" \
  -e "CLASS_ID=$CLASS_ID" \
  -e "ASSIGNMENT_ID=$ASSIGNMENT_ID" \
  -e ENABLE_SUBMIT=true \
  -e ENABLE_AI_GRADING_VUS="$VUS" \
  -e "VUS=$VUS" -e "RAMP=$RAMP" -e "HOLD=$HOLD" \
  -e "SUBMIT_STAGGER_SEC=$SUBMIT_STAGGER_SEC" \
  -e "GRADING_TIMEOUT_SEC=$GRADING_TIMEOUT_SEC" \
  -e LOADTEST_TOKENS_PATH=tokens.json \
  -e "SOLUTION_A=$SOLUTION_A" \
  -e "SOLUTION_B=$SOLUTION_B" \
  --out "json=$OUT" \
  classroom-load.js
