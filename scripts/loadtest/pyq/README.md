# Production PYQ load harness

This harness exercises individual class 10/12 student PYQs. It does not test classroom homework, 1,000 simultaneous submissions, or bulk signup. The owner authorized a maximum ₹2,000 test budget and a stop on new commitments at ₹1,600.

Keep `PYQ_RUN_DIR` outside the repository in a private directory. Its account manifest contains disposable credentials; never commit or publish it. Azure access is required for baseline configuration, monitoring, controlled account seeding and final cleanup. No deployment, schema migration, scaling or application feature change is part of this harness.

## Preparation

1. Record the deployed backend/corrector revisions, scaling and PostgreSQL connection cap.
2. Set `ALLOW_LIVE_PYQ_TEST=1` and run `prepare.cjs` in a fresh directory. It creates 1,000 unique verified students and five browser students, with distinct passwords/devices. This deliberately bypasses bulk email signup; the separate three-alias check exercises real signup. Resume an interrupted preparation only with `PYQ_RESUME=1` for the exact existing manifest.
3. `signup.cjs request` sends the three approved Gmail-alias verification emails. Put manually supplied codes in a private file, then use `PYQ_CODES_FILE` and `signup.cjs verify`. Record provider acknowledgement separately from human-assisted verification; neither proves precise inbox delivery time.
4. `fixtures.cjs` renders known PYQ answers into PDF and synthetic photographed-page JPEG fixtures. The JPEGs test the image-upload path; they do not establish handwriting or camera-photo accuracy. Inspect fixtures and PDF page counts before testing.
5. `calibrate.cjs` validates short correct/incorrect answers and a full paper. `ai-usage.cjs` reads model-specific Azure token metrics, which may include unrelated requests and telemetry delay. Write `cost-plan.json` with conservative per-attempt reserves. Without this file, grading batches are untested, rather than sent without a cost preflight.
6. Run `smoke.cjs` against its local fake server. `PYQ_SMOKE_USERS=1000` checks generator initialization with 1,000 identities. Installed Chrome and Playwright are needed for actual browser checks.

## Execution

`run.cjs` starts the k6 script, a private local control/measurement server, five browser contexts and monitoring. Browsing follows 10 → 50 → 100 → 250 → 500 → 1,000 students. The peak browsing assessment holds 1,000 for at least 15 minutes. Reads include catalogues, paper details, chapter questions and custom selections, with 5–10-second thinking time.

Each virtual user logs in with its own password and verifies its own `/users/me` identity. It uses legitimate password login to renew authentication before expiry; actual browser token refresh is measured separately. No rate-limit bypass headers or forged client addresses are used.

Latency includes HTTP request time plus connection setup. HTTP 201 is valid for custom selection creation. Unexpected authentication and rate-limit responses are failures. Only production API calls contribute to the application metrics; local control/measurement requests are excluded.

If browsing passes, grading batches release 10, 25 and 50 short submissions together, followed by five and ten full papers when budget permits. The first short batch includes one real-browser upload. Each accepted attempt is polled every four seconds and tracked for 15 minutes. Upload and report timings are separate. A failed/missing/inconsistent report stops larger batches. Budget-skipped levels remain untested.

Automatic stops include sustained browsing/login failures above 5%, browsing p95 above ten seconds for two minutes, three consecutive readiness failures and database connections at 85% of the actual cap. An operator can interrupt only the test controller with SIGINT. Continue tracking accepted attempts after traffic stops. A source connection/capacity problem makes the application-capacity result inconclusive.

## Recovery and cleanup

`verify.cjs` reconciles every recorded submission against test-owned database attempts, checks cross-account access denial, checks the shared paper catalogue for changes and verifies that students cannot edit shared answer keys. It records outstanding work; pending attempts must reach a terminal state before cleanup.

With `ALLOW_LIVE_PYQ_CLEANUP=1`, `cleanup.cjs` deletes only manifest-owned accounts, attempts and blobs under their exact prefixes. It refuses mismatched account ownership or active grading. It removes the named temporary PostgreSQL firewall rule and disposable credentials/codes. Authentication audit history is retained. Never delete the supplied mailbox owner's existing account.

For independent generators, keep cloud credentials and disposable student credentials private, restrict administrative access, and clean up the generator and any additional exact-IP firewall rule separately. Creating new infrastructure requires the owner's approval.

## Evidence

Keep raw request samples, phase summaries, browser screenshots, grading timelines, reports, Azure metrics, integrity checks and cleanup results. Report the highest passing browsing concurrency separately from grading concurrency, include failures and skipped stages, and identify source limitations. A completed low-load calibration is not a grading-concurrency pass.
