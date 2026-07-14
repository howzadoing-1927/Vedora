# Local classroom load test

Drive Nest `/api/v1` on **localhost** with **10 students** while you publish worksheets in the SPA and review AI feedback. Azure OpenAI keys still come from `.env`; only the app, DB, and Corrector run locally so you can change the grading path without redeploying Container Apps.

## Prerequisites (once)

- Node ≥ 20, npm ≥ 10, **k6** on `PATH`
- Postgres on `localhost:5432`, Redis on `6379`, Corrector on `8030`
- Root `.env` with `DATABASE_URL` for local Postgres and your Azure OpenAI vars
- `CORRECTOR_URL=http://127.0.0.1:8030`
- **AOAI must resolve from this machine** before Upload my own:

```bash
npm run loadtest:check-aoai
```

If DNS fails for `*.openai.azure.com`, copy the live **Endpoint** from Azure Portal → OpenAI / AI Foundry → Keys and Endpoint into `AZURE_OPENAI_ENDPOINT`, run `npm run sync:env`, restart Nest + Corrector, and re-check. Private-endpoint-only resources will not work for local OCR/k6 — use a public AOAI (or OpenAI direct) for the local loop.

Production matheo-prod currently uses `https://mathema-aoai-mpcj.openai.azure.com/` (instance `mathema-aoai-mpcj`). Do **not** use stale hosts that NXDOMAIN (e.g. old `*-eus-*` Foundry gateway CNAMEs).

```bash
npm install
# start postgres + redis (docker compose or local installs)
npm run sync:env
npm -w server exec -- prisma migrate deploy

export ALLOW_AZURE_LOADTEST_SEED=1
export DATABASE_URL='postgresql://mathema:mathema@localhost:5432/mathema?schema=public'
export LOADTEST_STUDENT_COUNT=10
export LOADTEST_PASSWORD='LoadTestPass1234'
npm run loadtest:seed

# Nest :4000 + Vite :5173 + Corrector :8030
npm run dev   # and separately start corrector if not in compose:
#   cd services/corrector && PYTHONPATH=. uvicorn app.main:app --host 0.0.0.0 --port 8030
```

## Accounts

| Who | Email | Password |
|-----|-------|----------|
| Teacher | `loadtest.teacher@vedora.load` | `LoadTestPass1234` |
| Students 01–10 | `loadtest.student.01@vedora.load` … `10@vedora.load` | same |
| Class | `loadtest-class-50` | join code `LOAD-50` |

Seed enrolls all 10 students into the class.

## Each iteration

### 1. Prefetch JWTs

```bash
export BASE_URL=http://localhost:4000/api/v1
export LOADTEST_PASSWORD='LoadTestPass1234'
export LOADTEST_STUDENT_COUNT=10
npm run loadtest:prefetch
```

### 2. You publish (Upload my own)

1. Open `http://localhost:5173/login` as the teacher
2. **Load Test Class 50** → Upload my own → enable AI grading → Publish
3. Copy `ASSIGNMENT_ID` from  
   `/app/teacher/classes/loadtest-class-50/assignments/<ASSIGNMENT_ID>/grading`

```bash
export ASSIGNMENT_ID='paste-uuid-here'
export CLASS_ID=loadtest-class-50
```

Prefer a **fresh** publish each iteration.

### 3. k6 submit (10 students)

From repo root (requires `ASSIGNMENT_ID` and fresh `tokens.json`):

```bash
export ASSIGNMENT_ID='paste-uuid-here'   # replace after UI publish
npm run loadtest:local
# equivalent: bash scripts/loadtest/run-local-k6.sh
```

Or the full `k6 run` command:

```bash
cd scripts/loadtest
k6 run \
  -e BASE_URL=http://localhost:4000/api/v1 \
  -e CLASS_ID=loadtest-class-50 \
  -e ASSIGNMENT_ID="$ASSIGNMENT_ID" \
  -e ENABLE_SUBMIT=true \
  -e ENABLE_AI_GRADING_VUS=10 \
  -e VUS=10 -e RAMP=1m -e HOLD=15m \
  -e SUBMIT_STAGGER_SEC=20 \
  -e GRADING_TIMEOUT_SEC=900 \
  -e LOADTEST_TOKENS_PATH=tokens.json \
  -e SOLUTION_A=fixtures/solution-a.pdf \
  -e SOLUTION_B=fixtures/solution-b.pdf \
  classroom-load.js
```

If every VU should use the same answer PDF, set both `SOLUTION_A` and `SOLUTION_B` to that file.

Target: `submit_ok` = **10/10**. JSON summary lands under `artifacts/load-tests/`.

### 4. You review feedback

Log into each `loadtest.student.0N@vedora.load` → Classes → Load Test Class 50 → Homework → assignment, or use the teacher grading hub.

### 5. Fix Corrector / grading path → republish → repeat

Restart Corrector after code changes. Re-prefetch tokens if JWTs expired. Helper for one student:

```bash
BASE_URL=http://localhost:4000/api/v1 \
CLASS_ID=loadtest-class-50 \
ASSIGNMENT_ID=... \
STUDENT_EMAIL=loadtest.student.02@vedora.load \
node scripts/loadtest/regrade-one.cjs
```

## Notes

- Auth is ~5 logins/min/IP — always prefetch before k6.
- `tokens.json` is gitignored.
- Do not use `publish-local-assignment.cjs` when you need to inspect Upload-my-own rendering.
- If Upload-my-own fails with `Name or service not known` / host does not resolve, run `npm run loadtest:check-aoai` and fix `AZURE_OPENAI_ENDPOINT` (Corrector fails fast before OCR retries).
