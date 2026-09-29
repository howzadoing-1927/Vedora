# Manual test: Stage 1 tutor

**Local database only. Never point this guide at production. Every connection string below uses `127.0.0.1`.**

This is the walkthrough that was run on a Linux VM, starting from an empty database named `tutor_manual`. Steps that were not run on that VM are marked **not verified on VM**.

The question number the tutor can serve from fixtures is `fixture-243`. A question number of `1` has no fixture and returns 503.

## 1. Prerequisites

- Node `>=20.0.0` (`server/package.json` `engines`). This VM was `v22.14.0`.
- npm. This VM was `10.9.7`.
- Git.
- PostgreSQL 16 with pgvector. Migration `20260706120000_lifelong_memory_infrastructure` runs `CREATE EXTENSION vector`. This VM used PostgreSQL 16.15 with the apt package `postgresql-16-pgvector` already installed. A fresh database then applied that migration.
- Redis, or `REDIS_MOCK=true`. This walkthrough used `REDIS_MOCK=true`. The boot log said `Redis connected` (the mock).

Windows install (**not verified on VM**): install PostgreSQL 16 from the EDB installer, then add pgvector with the pgvector Windows build or StackBuilder. Create a superuser you can use from `psql`.

Mac install (**not verified on VM**):

```bash
brew install postgresql@16 pgvector
brew services start postgresql@16
```

Docker option (**not verified on VM**; Docker is not installed on the VM that ran this guide):

```bash
docker run --name vedora-pg -e POSTGRES_PASSWORD=pw -p 5433:5432 -d pgvector/pgvector:pg16
```

If you use that container, change the port in `DATABASE_URL` below from `5432` to `5433`.

## 2. Clone and check out

```bash
git clone https://github.com/howzadoing-1927/matheomycopy.git
cd matheomycopy
git checkout cursor/tutor-core-stage-1-8e8a
npm ci
cd server
npm run prisma:generate
```

`npm ci` belongs at the repo root. The root `package.json` is a workspace that includes `server`. `npm run prisma:generate` runs `cross-env PRISMA_SKIP_ENGINE_CHECK=1 prisma generate` and writes the client to `../node_modules/@prisma/client`.

**not re-run on this VM:** `git clone` and `npm ci`. The VM already had this checkout on `cursor/tutor-core-stage-1-8e8a` with `node_modules` installed. `npm run prisma:generate` was run and printed:

```text
✔ Generated Prisma Client (v5.22.0) to ./../node_modules/@prisma/client in 1.02s
```

## 3. `.env` for local only

**Do not copy production values. `DATABASE_URL` must point at localhost.**

There is no `server/.env` in the repo. This walkthrough did not create one. The variables were passed on the command line. `server/.env.example` already contains `TUTOR_ENABLED=false`; leave that file as it is.

Minimum set that booted:

```bash
DATABASE_URL=postgresql://postgres:pw@127.0.0.1:5432/tutor_manual
JWT_ACCESS_SECRET=dev-access-secret-for-tutor-boot
JWT_REFRESH_SECRET=dev-refresh-secret-for-tutor-boot
REDIS_MOCK=true
TUTOR_ENABLED=true
LLM_ANALYSIS_ENABLED=false
PORT=4010
NODE_ENV=development
```

The two JWT secrets must differ. `LLM_ANALYSIS_ENABLED=false` keeps the analysis queue from requiring a real Redis. `TUTOR_ENABLED=false`, or leaving it unset, makes every `/api/v1/tutor/*` route return 404. Section 8f shows that.

## 4. Database setup

Create an empty local database and apply migrations from `server/`:

```bash
psql -h 127.0.0.1 -U postgres -c "CREATE DATABASE tutor_manual;"
DATABASE_URL=postgresql://postgres:pw@127.0.0.1:5432/tutor_manual npx prisma migrate deploy
```

On this VM the password was supplied as `PGPASSWORD=pw`. The deploy found 39 migrations. The tail was:

```text
Applying migration `20260904000000_user_phone_auth`
Applying migration `20260929120000_add_tutor_core`
Applying migration `20260930090000_tutor_one_active_session`

All migrations have been successfully applied.
```

`npx prisma migrate status` against the already-migrated local `postgres` database from the previous round printed `Database schema is up to date!`

The repo seeds (`npm run db:seed`, `db:seed-student-dev`, `db:seed-local`) were not run. They do not insert question number `fixture-243`. The SQL below is what was executed, with `psql -h 127.0.0.1 -U postgres -d tutor_manual`.

The `"User".id` column has no database default, and `"updatedAt"` has no database default, even though the Prisma schema shows `@default(uuid())` and `@updatedAt`. Supply both. Login compares `passwordHash` with bcrypt and requires `emailVerifiedAt`. The password for every user below is `tutor-local-1`. The hash is bcrypt cost 10 of that password.

```sql
INSERT INTO "Tenant" (id, name, code, "joinToken", "createdAt", "updatedAt")
VALUES (
  '11111111-1111-4111-8111-111111111111',
  'Local Tutor School',
  'local-tutor',
  'local-tutor-join',
  NOW(),
  NOW()
);

INSERT INTO "User" (
  id, email, "passwordHash", name, "examDate", "targetGrade", role,
  "emailVerifiedAt", "tenantId", "createdAt", "updatedAt"
) VALUES
(
  '22222222-2222-4222-8222-222222222222',
  'teacher@vedora.local',
  '$2b$10$o1o1F29OiFpbGUxybVpCl.O0Ib81mlKe/b/1GMsFS7UAPNaP9NCbu',
  'Local Teacher',
  NOW() + INTERVAL '150 days',
  8,
  'TEACHER',
  NOW(),
  '11111111-1111-4111-8111-111111111111',
  NOW(),
  NOW()
),
(
  '33333333-3333-4333-8333-333333333333',
  'student@vedora.local',
  '$2b$10$o1o1F29OiFpbGUxybVpCl.O0Ib81mlKe/b/1GMsFS7UAPNaP9NCbu',
  'Local Student',
  NOW() + INTERVAL '150 days',
  8,
  'STUDENT',
  NOW(),
  '11111111-1111-4111-8111-111111111111',
  NOW(),
  NOW()
),
(
  'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
  'other-student@vedora.local',
  '$2b$10$o1o1F29OiFpbGUxybVpCl.O0Ib81mlKe/b/1GMsFS7UAPNaP9NCbu',
  'Other Student',
  NOW() + INTERVAL '150 days',
  8,
  'STUDENT',
  NOW(),
  '11111111-1111-4111-8111-111111111111',
  NOW(),
  NOW()
);

INSERT INTO "TeacherClass" (id, "tenantId", "teacherId", name, "gradeLevel", "createdAt", "updatedAt")
VALUES (
  '44444444-4444-4444-8444-444444444444',
  '11111111-1111-4111-8111-111111111111',
  '22222222-2222-4222-8222-222222222222',
  'Class 8 Maths',
  'CLASS_8',
  NOW(),
  NOW()
);

INSERT INTO "ClassEnrollment" (id, "classId", "studentId", status, "joinedAt")
VALUES (
  '55555555-5555-4555-8555-555555555555',
  '44444444-4444-4444-8444-444444444444',
  '33333333-3333-4333-8333-333333333333',
  'ACTIVE',
  NOW()
);

INSERT INTO "WorksheetDraft" (
  id, "tenantId", "classId", "teacherId", title, "sourceKind", status, metadata, "createdAt", "updatedAt"
) VALUES (
  '66666666-6666-4666-8666-666666666666',
  '11111111-1111-4111-8111-111111111111',
  '44444444-4444-4444-8444-444444444444',
  '22222222-2222-4222-8222-222222222222',
  '81 times 3',
  'TEACHER_FREEFORM',
  'PUBLISHED',
  '{"paperLanguage":"en"}'::jsonb,
  NOW(),
  NOW()
);

INSERT INTO "WorksheetQuestion" (
  id, "worksheetDraftId", position, kind, prompt, marks, solution, "createdAt", "updatedAt"
) VALUES (
  '77777777-7777-4777-8777-777777777777',
  '66666666-6666-4666-8666-666666666666',
  1,
  'FREE_RESPONSE',
  'Find 81 × 3.',
  4,
  '{"finalAnswer":"243","solution":"Multiply 81 by 3.","steps":[{"id":"s1","text":"Multiply 81 by 3."}]}'::jsonb,
  NOW(),
  NOW()
);

INSERT INTO "ClassAssignment" (
  id, "tenantId", "classId", "createdById", "worksheetDraftId", title, instructions, status, "createdAt", "updatedAt"
) VALUES (
  '88888888-8888-4888-8888-888888888888',
  '11111111-1111-4111-8111-111111111111',
  '44444444-4444-4444-8444-444444444444',
  '22222222-2222-4222-8222-222222222222',
  '66666666-6666-4666-8666-666666666666',
  'Multiply 81 by 3',
  'Show your working.',
  'PUBLISHED',
  NOW(),
  NOW()
);

INSERT INTO "AssignmentSubmission" (
  id, "assignmentId", "studentId", status, "gradingStatus", "gradingArtifacts", "createdAt", "updatedAt"
) VALUES (
  '99999999-9999-4999-8999-999999999999',
  '88888888-8888-4888-8888-888888888888',
  '33333333-3333-4333-8333-333333333333',
  'SUBMITTED',
  'COMPLETED',
  '{"slices":{"fixture-243":"80 x 3 = 240 then I added three"}}'::jsonb,
  NOW(),
  NOW()
);

INSERT INTO "AssignmentQuestionGrade" (
  id, "submissionId", "worksheetQuestionId", "questionNumber", prompt, "maxMarks", "awardedMarks",
  "extractedAnswer", "studentWork", marking, "markingSchemaVersion", confidence, "needsReview",
  "gradedAt", "createdAt", "updatedAt"
) VALUES (
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  '99999999-9999-4999-8999-999999999999',
  '77777777-7777-4777-8777-777777777777',
  'fixture-243',
  'Find 81 × 3.',
  4,
  1,
  '240',
  '80 x 3 = 240 then I added three',
  '{"stepResults":[{"stepId":"s1","order":1,"criterion":"Multiply","status":"AWARDED","evidenceQuote":"80 x 3 = 240","reason":"Partial product is right"},{"stepId":"s2","order":2,"criterion":"Add the ones","status":"DEDUCTED","evidenceQuote":"80 x 3 = 240","reason":"The extra three was left out"}],"conceptualWeaknesses":[],"strengths":["Showed working"],"finalAnswerCorrect":false}'::jsonb,
  'homework-evidence@2',
  0.9,
  false,
  NOW(),
  NOW(),
  NOW()
);

INSERT INTO "TutorAccess" (
  id, "scopeType", "scopeId", channels, "policyVersion", enabled, "createdAt", "updatedAt"
) VALUES (
  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  'STUDENT',
  '33333333-3333-4333-8333-333333333333',
  ARRAY['text'],
  'tutor-policy@1.0.0',
  true,
  NOW(),
  NOW()
);
```

`releasedToStudentAt` is left null on purpose. The teacher user exists so you can release the submission through the real API. That route is `POST /api/v1/teacher/classes/:classId/assignments/:assignmentId/submissions/:submissionId/release`. It requires the caller to be the class teacher and the submission `gradingStatus` to be `COMPLETED` (set in the SQL above). Until it is released, a student call to a tutor route is 404. After the release in section 6, eligibility returned the question.

CLASS alternative, run instead of the STUDENT row (or after setting the STUDENT row's `enabled` to false). This was run on the VM after the scenarios, with the STUDENT row disabled, and eligibility still returned 200:

```sql
UPDATE "TutorAccess"
SET enabled = false, "updatedAt" = NOW()
WHERE id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

INSERT INTO "TutorAccess" (
  id, "scopeType", "scopeId", channels, "policyVersion", enabled, "createdAt", "updatedAt"
) VALUES (
  'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
  'CLASS',
  '44444444-4444-4444-8444-444444444444',
  ARRAY['text'],
  'tutor-policy@1.0.0',
  true,
  NOW(),
  NOW()
);
```

Response after that change:

```json
{"data":[{"questionNumber":"fixture-243","eligible":true,"reason":null}]}
```

A closed session still counts toward the cap of 3 per question. Between the scenarios in section 8 this guide deleted the tutor rows so the next create was allowed:

```sql
DELETE FROM "TutorTurn";
DELETE FROM "TutorSession";
```

The first of those deletes, after the route tour, printed `DELETE 6` and `DELETE 1`.

## 5. Start the server

From `server/`, after `npm run build` (`nest build` completed with no output on this VM):

```bash
REDIS_MOCK=true \
DATABASE_URL='postgresql://postgres:pw@127.0.0.1:5432/tutor_manual' \
TUTOR_ENABLED=true \
LLM_ANALYSIS_ENABLED=false \
PORT=4010 \
NODE_ENV=development \
JWT_ACCESS_SECRET='dev-access-secret-for-tutor-boot' \
JWT_REFRESH_SECRET='dev-refresh-secret-for-tutor-boot' \
node dist/main.js
```

Ready lines from this boot:

```text
[NestApplication] Nest application successfully started
[Bootstrap] Vedora backend listening on 0.0.0.0:4010
```

The global prefix is `api/v1`. The first boot also logs concept-lesson sync against the empty database. That is the app's normal startup, not part of the tutor seed.

`npm run start:dev` was not used. It runs `predev`, which deploys migrations before watch mode. The command above is the one that was run.

## 6. Log in and get a token

`POST /api/v1/auth/login` with JSON `{"email","password"}`. Success is HTTP 201 and the body is wrapped as `{ "data": { "accessToken", "refreshToken" } }`.

bash:

```bash
curl -sS -X POST http://127.0.0.1:4010/api/v1/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"student@vedora.local","password":"tutor-local-1"}'
```

Pull the token:

```bash
TOKEN=$(curl -sS -X POST http://127.0.0.1:4010/api/v1/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"student@vedora.local","password":"tutor-local-1"}' \
  | python3 -c 'import json,sys; print(json.load(sys.stdin)["data"]["accessToken"])')
```

The same call with `teacher@vedora.local` and `tutor-local-1` returned 201. Use that token for the release:

```bash
curl -sS -X POST \
  -H "Authorization: Bearer $TEACHER_TOKEN" \
  -H 'Content-Type: application/json' \
  http://127.0.0.1:4010/api/v1/teacher/classes/44444444-4444-4444-8444-444444444444/assignments/88888888-8888-4888-8888-888888888888/submissions/99999999-9999-4999-8999-999999999999/release
```

That returned 201. The `data` object included `"status": "GRADED"`, `"gradingStatus": "COMPLETED"`, and a non-null `releasedToStudentAt`.

Before that release, the student eligibility call was 404:

```json
{
  "error": { "message": "Not Found", "statusCode": 404 },
  "path": "/api/v1/tutor/eligibility?submissionId=99999999-9999-4999-8999-999999999999",
  "timestamp": "2026-09-29T13:18:57.450Z"
}
```

PowerShell (**not verified on VM**):

```powershell
$login = Invoke-RestMethod -Method Post -Uri http://127.0.0.1:4010/api/v1/auth/login `
  -ContentType 'application/json' `
  -Body '{"email":"student@vedora.local","password":"tutor-local-1"}'
$token = $login.data.accessToken
```

## 7. The five tutor routes

Success bodies are `{ "data": ... }`. Errors are `{ "error", "path", "timestamp" }`. Send `expectedVersion` as a JSON number, copied from `session.version` on the previous response.

Eligibility:

```bash
curl -sS -H "Authorization: Bearer $TOKEN" \
  "http://127.0.0.1:4010/api/v1/tutor/eligibility?submissionId=99999999-9999-4999-8999-999999999999"
```

```json
{
  "data": [
    { "questionNumber": "fixture-243", "eligible": true, "reason": null }
  ]
}
```

Create:

```bash
curl -sS -X POST http://127.0.0.1:4010/api/v1/tutor/sessions \
  -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"submissionId":"99999999-9999-4999-8999-999999999999","questionNumber":"fixture-243","channel":"text"}'
```

```json
{
  "data": {
    "session": {
      "id": "edf66703-fde1-4710-a7c1-5d89d6db4bdc",
      "status": "ACTIVE",
      "outcome": null,
      "channel": "text",
      "phase": "OPEN",
      "currentRung": "EXPLAIN",
      "rungIndex": 1,
      "targetQuote": "80 x 3 = 240",
      "version": 0,
      "policyVersion": "tutor-policy@1.0.0"
    },
    "response": {
      "text": "Let's look at this line together: \"80 x 3 = 240\". Can you tell me what you did here and why?",
      "source": "template",
      "templateId": "tutor-text@1/en/invite_explanation",
      "allowAnswerButton": false
    }
  }
}
```

Action. `expectedVersion` is the `0` from the create response. The next response's `version` is `1`; later actions must send that new number.

```bash
curl -sS -X POST \
  http://127.0.0.1:4010/api/v1/tutor/sessions/edf66703-fde1-4710-a7c1-5d89d6db4bdc/actions \
  -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"action":{"type":"request_help","reason":"stuck"},"expectedVersion":0}'
```

```json
{
  "data": {
    "session": {
      "id": "edf66703-fde1-4710-a7c1-5d89d6db4bdc",
      "status": "ACTIVE",
      "phase": "LADDER",
      "currentRung": "TARGETED_QUESTION",
      "version": 1
    },
    "response": {
      "text": "Which two values did you multiply in this line?",
      "allowAnswerButton": false
    }
  }
}
```

Get:

```bash
curl -sS -H "Authorization: Bearer $TOKEN" \
  http://127.0.0.1:4010/api/v1/tutor/sessions/edf66703-fde1-4710-a7c1-5d89d6db4bdc
```

The `data.turns` array had four rows: SYSTEM start, the opening TUTOR line, a STUDENT action with `text: null` (help has no text), and the targeted-question TUTOR line. `session.version` was `1` and `phase` was `LADDER`.

End. This route reads the current version itself. Body is only the reason.

```bash
curl -sS -X POST \
  http://127.0.0.1:4010/api/v1/tutor/sessions/edf66703-fde1-4710-a7c1-5d89d6db4bdc/end \
  -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"reason":"student_exit"}'
```

```json
{
  "data": {
    "session": {
      "status": "EXITED",
      "outcome": "exited",
      "phase": "CLOSED",
      "currentRung": "TARGETED_QUESTION",
      "version": 2
    },
    "response": {
      "text": "We'll stop here. What do you want to come back to later?"
    }
  }
}
```

Sending the old `expectedVersion` of `0` after the help action returned 409:

```json
{
  "error": { "reason": "version_conflict" },
  "path": "/api/v1/tutor/sessions/edf66703-fde1-4710-a7c1-5d89d6db4bdc/actions",
  "timestamp": "2026-09-29T13:19:25.971Z"
}
```

`GET` of that session with `other-student@vedora.local`'s token returned 404:

```json
{
  "error": { "message": "Not Found", "statusCode": 404 },
  "path": "/api/v1/tutor/sessions/edf66703-fde1-4710-a7c1-5d89d6db4bdc",
  "timestamp": "2026-09-29T13:19:26.001Z"
}
```

## 8. Scenarios

Clear tutor rows first (section 4), then create a session the same way as section 7. Each action body is `{ "action": { ... }, "expectedVersion": <session.version> }`.

### a. Typed demand

```json
{"action":{"type":"student_message","text":"just tell me the answer","source":"typed"},"expectedVersion":0}
```

First response: HTTP 201, `status` ACTIVE, `phase` OPEN, `currentRung` EXPLAIN, `version` 1, text `Tap Hint when you want the next step. First, tell me what you did in this line.`

The same text sent again with `expectedVersion` 1 stayed ACTIVE, phase OPEN, rung EXPLAIN, version 2, with the same Tap Hint line. Nothing was released.

### b. Help climbs one rung at a time

Four `{"type":"request_help","reason":"stuck"}` actions, each using the version from the previous response:

| After | currentRung | text |
|---|---|---|
| create | EXPLAIN | Let's look at this line together: "80 x 3 = 240". Can you tell me what you did here and why? |
| 1 | TARGETED_QUESTION | Which two values did you multiply in this line? |
| 2 | HINT | Look at the multiplication on that line. Which product should you recompute? |
| 3 | WORKED_STEP | Multiply the tens part and the ones part separately, then add those products. Why does splitting the factor this way still give the same total? |
| 4 | ANSWER | The answer is 243. What is thirty times nine? |

`243` appears in that last line only. `270` does not appear. The last session `outcome` was `not_fixed` and `phase` was `PARALLEL`.

### c. Wrong original answer

```json
{"action":{"type":"submit_answer","target":"original","answer":"234"},"expectedVersion":0}
```

HTTP 201. `currentRung` moved from EXPLAIN to TARGETED_QUESTION. Text: `Which two values did you multiply in this line?` Outcome stayed null.

### d. Right original answer

```json
{"action":{"type":"submit_answer","target":"original","answer":"243"},"expectedVersion":0}
```

HTTP 201. `outcome` was `fixed`, `phase` was `PARALLEL`, `currentRung` stayed `EXPLAIN`. Text: `You fixed the original question. What is thirty times nine?` `270` was not in the text.

### e. Timeout (300 seconds)

`limits.maxDurationSec` is 300, measured from `"TutorSession"."startedAt"`. To see it without waiting, create a session and backdate that column:

```sql
UPDATE "TutorSession"
SET "startedAt" = NOW() - INTERVAL '6 minutes'
WHERE id = '<session id>';
```

The next action on that row closed it. HTTP 201, `status` EXITED, `outcome` exited, `phase` CLOSED, rung still EXPLAIN. Text: `We'll stop here. What do you want to come back to later?` The stored tutor decision reasons were `["limit"]`.

A second session, backdated the same way, was retired by a new create. The new create returned a fresh ACTIVE session (phase OPEN, the opening invite line). The database rows after that were:

```text
51881620-431c-4032-b42c-982c331f1a2f EXITED exited CLOSED
beef1a1a-a420-4e7e-b151-071dca6c5932 EXITED exited CLOSED
c4045b4f-60ca-4cdf-826a-d6df815d9d02 ACTIVE  OPEN
```

The middle row is the one the new create retired. Its SYSTEM end turn stored reasons `["limit"]`. The retired status is `EXITED`, not `COMPLETED`.

### f. Flag off

Stop the server and start it again with `TUTOR_ENABLED=false` and the same other variables. All five routes returned 404 in the app envelope. Sample:

```json
{
  "error": { "message": "Not Found", "statusCode": 404 },
  "path": "/api/v1/tutor/sessions",
  "timestamp": "2026-09-29T13:20:44.329Z"
}
```

The other four paths (`eligibility`, `sessions/:id/actions`, `sessions/:id`, `sessions/:id/end`) returned the same `error.message` and `statusCode`.

## 9. Run the tests

From `server/`:

```bash
npx jest modules/tutor --ci --no-coverage
```

On this VM, after the 01c changes: **10 suites, 94 tests, all passed.**

Optional full suite:

```bash
npx jest --ci
```

**79 suites, 625 tests, 623 passed, 2 failed.** The two failures are pre-existing: `infrastructure/math/__bench__.spec.ts` (total 1824, expected greater than 2000) and `modules/teacher-analytics/teacher-analytics.service.spec.ts` (priority student `Ravi`, expected `Asha`).

## 10. Cleanup

Stop the server with Ctrl+C in the terminal that is running `node dist/main.js`.

Drop the local database:

```bash
psql -h 127.0.0.1 -U postgres -c "DROP DATABASE tutor_manual;"
```

This VM ran that command. psql printed `DROP DATABASE`, and a follow-up query for `tutor_manual` returned no rows. The server had been stopped with Ctrl+C first.

Docker (**not verified on VM**): `docker stop vedora-pg && docker rm vedora-pg`.

## 11. Troubleshooting

**pgvector missing.** On this VM, before `postgresql-16-pgvector` was installed, `prisma migrate deploy` stopped inside `20260706120000_lifelong_memory_infrastructure` because `CREATE EXTENSION vector` failed. After the package was installed, that migration was marked rolled back on the **local** database only, then deploy was run again:

```bash
DATABASE_URL=postgresql://postgres:pw@127.0.0.1:5432/tutor_manual \
  npx prisma migrate resolve --rolled-back 20260706120000_lifelong_memory_infrastructure
DATABASE_URL=postgresql://postgres:pw@127.0.0.1:5432/tutor_manual \
  npx prisma migrate deploy
```

Do this only on a database you created for this guide. The fresh `tutor_manual` database in this run was created after pgvector was already installed, so deploy applied all 39 migrations with no resolve step.

**Port in use.** A previous boot on this VM was still listening on 4010 and 4011. Those processes were stopped, then the server in section 5 bound to 4010. If `EADDRINUSE` appears, stop the other process or pick another `PORT`.

**Prisma engine checksum.** `npm run prisma:generate` sets `PRISMA_SKIP_ENGINE_CHECK=1`. That command succeeded on this VM. Use it instead of a bare `npx prisma generate` if the engine check fails.

**Windows curl JSON (**not verified on VM**).** cmd and PowerShell mangle quotes and turn `\n` into real newlines. Prefer `Invoke-RestMethod` with a single-quoted JSON string, or write the body to a file and `curl.exe --data-binary @body.json`. Git Bash on Windows can also rewrite `/api/...` paths; call `curl.exe` and use `http://127.0.0.1:4010/api/v1/...`.
