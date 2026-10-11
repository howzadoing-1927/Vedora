# Launch security checkpoint — 11 October 2026

Target: 06:00 India time. Launch scope clarified by user: individual student signup and PYQ attempts; classroom homework is not part of launch.
Status: backend security fixes and the approved PYQ answer-key restriction deployed. Live OTP login, PYQ catalogue, answer-sheet submission and grading checks passed. Fresh-account signup was tested in isolation; the supplied live test email was already registered. Frontend SVG rendering changes remain local and are not part of this backend image.

## Approved permission fixes

- Teacher overrides require an active authorized teacher/admin and access to the specified student. The record's actual owner must match that student before mutation. History reads also require access.
- Private AI insight, weekly-report and recommendation feedback checks target ownership and staff relationships. Shared explanation feedback returns only the requesting rater's comments. Submitted feedback roles cannot impersonate another account role.
- Recommendation result writes require the authenticated student's ownership.

These follow the user's approval of this stage and subsequent explicit deployment approval. No student records were edited during deployment validation.

## Verification

- Full backend: 623 passed, 2 failed. Both failures reproduced with original source: teacher analytics ordering and deterministic benchmark dataset size.
- Synthetic HTTP security suite: 25 passed, including a repeat in the isolated release folder. Real controllers/services are used with mocked records and storage; this is not a test against real production student accounts.
- Fresh isolated npm installation, Prisma client generation, backend and frontend compilation passed. No environment files were copied and no database migration was run.
- Node 22 local runtime smoke: email stream transport, protobuf, YAML and Jaeger imports passed. No email was sent.
- Backend-only installation and production pruning reproduced workspace-local nodemailer placement. Dockerfile now preserves both hoisted and workspace-local dependencies; their imports pass after pruning.
- Local npm production audit: 0 critical, 0 high, 44 moderate, 2 low. This does not cover all deployed images or OS packages.
- Read-only corrector inventory: 66 Python packages scanned. Only pip 25.0.1 had advisory matches (package installation tooling). Math helper inventory unavailable because no replica was running. No Python packages were changed.
- Diagram samples were visually checked on desktop, mobile and print. Sizing and missing SVG namespace compatibility are fixed. SVGs relying on page styles can still look different when rendered as images.

## Release artifact and evidence

Isolated source: `/private/tmp/vedora-security-release-20261011`.
Baseline: `41fb32121923694bcb3327d9a37fa6f01703fb0c`.
Observed live backend image: `mathemaacrmpcjrbbnq3n5s.azurecr.io/mathema-backend:be526b3`.

The release manifest excludes unrelated interface edits and local secrets. The folder includes `security-changes.patch`, `security-release-manifest.json`, `clean-build.log`, `isolated-security-tests.log` and `docker-build.log`. Original full test evidence is `/private/tmp/vedora-authorized-final-full-tests.log`; baseline failure reproduction is `/private/tmp/vedora-baseline-check/results.log`.

## Pending before release approval

Local Linux Docker build failed while fetching `node:22-alpine` because Docker Hub timed out. The user then approved an Azure registry build. Azure run `cu4` succeeded, building and pushing `mathemaacrmpcjrbbnq3n5s.azurecr.io/mathema-backend:security-20261011-0305` with digest `sha256:9ebd3afb9d4f7261efd2306d981f2d98a0007f5a1d55308638729b373dc71fb4`. Run `cu3` failed because the upload preparation excluded the source `uploads` folder; that preparation mistake was corrected and every backend source file compared with the tested release before retry.

Backend-only production dependency audit, matching the image installation: zero critical/high, 42 moderate, 2 low. After the build approval, the user explicitly requested deployment of the fixes.

The exact Azure-built image was pulled by digest and started locally with a disposable PostgreSQL/Redis network, synthetic JWT secrets and no production credentials. Its existing startup command successfully applied migrations to the empty local database and started the backend. Docker health was healthy. Twenty-two HTTP checks passed: OTP signup with mock mail, password login, current-user reads, profile access, denial of another student's profile/mastery, owner file download, denial of another student's file download, absence of public upload serving, anonymous metrics denial, and rejection of HTML masquerading as a PNG. Two additional checks confirmed readiness returns 503 during a Redis outage and recovers to 200 after restart.

Real email delivery, Azure blob downloads and provider-backed AI homework grading were not exercised by these isolated tests. Idle queue connections emitted command-timeout errors under the local configuration; their Redis-client timeout configuration is unchanged by this release. Queue grading still requires verification. Results: `/private/tmp/vedora-security-release-20261011/container-smoke-results.json`; Azure build evidence: `azure-build-cu4-status.json` and `azure-build-cu4.log` in the same folder.

The existing container startup command runs `prisma migrate deploy`. Read-only `npx --no-install prisma migrate status` on live revision `mathema-backend--0000131` confirmed all 41 migrations are applied and the database schema is up to date. No new schema migration is included in these security changes.

## Production deployment result

Revision `mathema-backend--security-20261011-0320` is healthy/running and receives 100% of traffic. The image was deployed by the exact tested digest. Existing production configuration was retained. Azure kept the previous healthy revision serving during activation. Initial checks reached that old revision; the final checks after traffic switched passed all seven expected responses: liveness/readiness 200, metrics 404, public upload path 404, anonymous private-file/profile access 401, and Google client configuration 200.

Rollback image: `mathemaacrmpcjrbbnq3n5s.azurecr.io/mathema-backend:be526b3`. Rollback was not needed. Evidence: `pre-deploy-state.json`, `deploy-result.json`, `post-deploy-revisions.json`, and `production-anonymous-smoke.json` in the isolated release folder. A dedicated test email/account was requested for authenticated live signup, file access and homework verification. That test remains pending; no real student data was accessed.

## Remaining findings

- PYQ-specific review found that `PATCH /students/study/pyqs/questions/:questionId/solution` let an authenticated student update the shared `pyq_question_solutions` row without administrator authorization. User explicitly approved restricting this to verified administrators. Controller now uses the verified administrator guard; 27 synthetic HTTP checks passed, including denial before writes for students/teachers, permitted administrator edits, and unchanged student paper reads. Backend compilation passed. Azure build cu5 succeeded and the follow-up image was deployed as revision `mathema-backend--security-pyq-20261011`, digest `sha256:8ac897d5ba9e7f58ea6fc2917790b4c0ba873f9afbb3750206ca9f181cc6ee90`. The live student account received 403 for an empty-body edit request, without changing any answer. Six final production checks passed, including health/readiness, hidden metrics, authenticated catalogue access and the retained completed grading report.
- The user authorized `prakhar6218@gmail.com` as a test account. It already exists as an active verified student. Live OTP login succeeded using the user-provided code; the existing password was not changed. The authenticated catalogue returned eight Class 10 papers and fourteen chapters. A 38-question paper loaded successfully. One custom PYQ attempt, using the first public question and a one-page test answer PDF, completed production grading with a report and 1/1 score. Test attempt ID: `f6654833-2c59-4665-90f6-1628f8e990ed`. This demonstrates one live path, not concurrent-load capacity or accuracy across all questions. The temporary test session was logged out and its local token file removed. The report remains in the dedicated test account.
- Production metrics now deny anonymous requests with 404. Monitoring needs a configured bearer token to access them.
- Database has seven-day backups, but recovery has not been tested. Public networking and the AllowAzureServices firewall rule remain.
- Password reset does not explicitly invalidate every existing login token; a session revocation design remains pending.
- Edge abuse protection and historical private-question access need further verification.
- Added AI controller limits are 20–30 requests per user per endpoint per minute. They do not cover the classroom homework submission route; AI processing can still encounter its existing internal limits or provider failures.
- User confirms the historical Mathpix trial key is inactive; this was not independently verified.

This is a bounded launch assessment. It does not establish that every attack path has been tested or that the application is unhackable.

## GitHub CI release — 11 October 2026

User approved publishing the already-deployed backend security fixes and merging into `howzadoing-1927/matheomycopy/main`. Security commit `94bcca5ce9800c34036136ca383624bf827df81a` was merged through [PR #19](https://github.com/howzadoing-1927/matheomycopy/pull/19) as `59bbd8a9c0c4c9ccced2ad19098ee22c13b0cc7d`. The merged tree matches the tested security commit. It contains 61 backend/security dependency files from the isolated release, with frontend source and workflow changes excluded.

Fresh locked dependency installation, Prisma generation, backend build, frontend build and 81 security regression tests across ten suites passed. [GitHub CI run 38097830704](https://github.com/howzadoing-1927/matheomycopy/actions/runs/38097830704) completed successfully, building and deploying the backend and rebuilding/publishing the frontend because shared dependency files changed. No direct Azure deployment command was used for this release.

Azure revision `mathema-backend--0000133`, created at 05:50:14 IST, is healthy/running and receives 100% of traffic. It runs `mathema-backend:59bbd8a`, matching the merged GitHub commit. Eight live health/anonymous-access/website checks passed, followed by another public website HTTP 200 check after frontend publication. These checks do not establish capacity or resolve the earlier full-paper grading failure. Frontend diagram fixes remain unpublished. Evidence: `/private/tmp/vedora-security-publish-result.json` and associated `vedora-security-github-*` files.
