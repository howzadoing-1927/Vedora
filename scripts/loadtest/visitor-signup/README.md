# Vedora visitor and signup load test

**Preparation status: implemented and locally checked. The live 1,000-visitor workload has not run.** Cloud execution requires approval of this change and the cost sheet below, followed by a manual GitHub Actions dispatch. A PR runs validation only.

## Scope and environments

- Live: `https://www.vedoraai.tech`, first-party assets, scrolling, navigation and registration-page access. No production signup form is submitted.
- Isolated: a frontend built from the same reviewed source and the deployed backend image `mathema-backend:59bbd8a`, pinned to its registry digest at execution. Actual OTP generation, password hashing, account creation and onboarding use fresh PostgreSQL and Redis instances. No personal data is copied.
- Main cohort: 980 k6 sessions plus 20 Playwright Chrome contexts, 500 Class 10 and 500 Class 12 students. Ten browser contexts emulate mobile and ten desktop. Mobile samples additionally use 80 ms latency and 1.6 Mbps download throughput.
- Separate smoke cohort: ten synthetic accounts, including two browser journeys, outside the main 1,000 count.
- No uploads, submissions, grading, search-engine requests, production API changes, schema changes, rate-limit changes or production infrastructure changes.

The matching isolated backend uses one CPU/two GiB per instance, one to five replicas and HTTP concurrency 20. PostgreSQL 16 uses General Purpose D2ds_v5, 32 GiB P4 storage and `max_connections=50`. Managed Redis uses Balanced_B0, TLS port 10000 and OSSCluster. Isolated frontend delivery uses nginx on a separate Container App; live frontend capacity is measured on the published website, not this copy.

### Test-only signup rate buckets

`Dockerfile.test` adds a preload to a separate image. Only POST request-signup-otp, verify-signup-otp and finish-signup accept a signed session as their rate-limit tracker. Limits still apply per signed identity. Invalid signatures use the original guard. The preload refuses a production resource group/database or an external email provider. The production image and source have no bypass switch. The HMAC key stays in private temporary files and secure Container App secrets.

Mailpit accepts only `@signup.vedora.test`, retains 2,000 messages and has no external forwarding. Its API is bound to localhost; SMTP and the authenticated coordinator are private to the test VNet. The collector retrieves the actual random OTP for each identity. Passwords, codes, JWTs and mailbox contents never enter the published evidence.

## Approval and cost sheet — 11 October 2026

Approval requested: merge this test-only PR; provision the dedicated resource group and two generators; run the workload; save sanitized results; remove all temporary resources and only this run's test registry images. No production release is requested.

Current Central India INR reference estimates from Microsoft's Retail Prices API:

| Item | Reference hourly cost |
|---|---:|
| Protocol generator D4as_v5 | ₹10.6548 |
| Browser generator D8as_v5 | ₹21.3096 |
| PostgreSQL D2ds_v5, two vCores | ₹23.9974 |
| Managed Redis Balanced_B0 | ₹1.6318 |
| Five maximum backend replicas, active CPU/memory | ₹52.20 |
| Isolated frontend, active CPU/memory | ₹5.22 |
| Core total | ₹115.01 |

Allow **₹200/hour plus ₹400 fixed contingency**, for a maximum four-hour lifetime: **₹1,200 estimated commitment**. The contingency covers disk/network/logging/registry/storage/request charges and pricing variation. Stop adding traffic at estimated ₹1,600 and reserve ₹400 for outstanding work and cleanup within the ₹2,000 additional budget. This is an estimate, not an Azure billing cap; usage reporting is delayed. Recheck retail rates before provisioning and refuse increases beyond the contingency.

Microsoft notes that non-USD rates are reference estimates: [Retail Prices API](https://learn.microsoft.com/en-us/rest/api/cost-management/retail-prices/azure-retail-prices). The Free Static Web Apps plan includes 100 GB monthly bandwidth; resource inventories include the PWA's background cache downloads, approximately 6.4 MiB per new session in the local build. That is approximately 6.7 GB for 1,000 sessions before navigation and protocol overhead. Existing usage telemetry must be recorded; sparse Azure bandwidth samples must not be treated as a complete billing record. [Static Web Apps quotas](https://learn.microsoft.com/en-us/azure/static-web-apps/quotas).

Read-only checks confirmed the selected VM SKUs and Ubuntu image are available without subscription restrictions, with enough regional/family core quota for twelve generator cores. Both isolated Bicep templates compile locally. Provisioning still depends on regional capacity and the existing GitHub OIDC identity's permissions. The Azure credential names already exist; their values were not exposed. Execution needs permission to create/delete this temporary group and its resources, read production metadata and the existing image, and push/delete uniquely named test images. No role assignments or production changes are made automatically.

## Sequence and timing after approval

1. Provision/prepare (90–150 minutes): verify the deployed version and quotas/prices, preview changes, create only the owned test group, bootstrap the two generators, build test images in CI and inventory published resources.
2. Validate (15–20 minutes): smoke accounts, OTP capture, real signup/onboarding, baseline response samples and generator checks. A failed smoke signup blocks the main cohort.
3. Main test (25–30 minutes): synchronize release, target a ≤2-second arrival window, explore for 90 seconds, then synchronize isolated signup starts. Observe browsing for at least fifteen minutes. First arrivals are separate from later requests. k6 reuses within-session asset caches; a new session starts without an existing cache. PWA precaching runs in the background.
4. Recover/report/cleanup (20–30 minutes): reconcile all expected accounts against the database, compare responsiveness to baseline, save evidence, delete only run-owned resources/images and confirm deletion. CI includes a second cleanup job for execution failures.

The actual benchmark phase is shorter than the whole process because provisioning and validation occur first. The production link remains usable during testing, but live traffic may reveal slowdowns; safety stops halt additional generated traffic while accepted isolated registrations finish.

## Metrics and honest outcomes

- Exact starts, burst spread, per-second request counts, transferred protocol bytes, first-attempt errors/timeouts/rate limits, p50/p75/p95/p99/max response times including connections and transfer.
- All 1,000 accounts must complete within sixty seconds; processing p95 ≤15 seconds, separately reporting Mailpit capture wait. Every signup endpoint and public request group must have errors <1%, p95 ≤2 seconds, p99 ≤5 seconds.
- Browser LCP p75 ≤2.5 seconds, INP p75 ≤200 milliseconds and CLS p75 ≤0.1, separately by profile and homepage/registration page. Include console/page errors, broken images, long tasks and frame pauses. [Web Vitals guidance](https://web.dev/articles/vitals).
- SQL reconciliation checks IDs, email identity, class, student role and completed onboarding. Smoke accounts are distinct from the main manifest.
- Generator CPU, usable memory, event-loop lag; Azure backend replica/CPU/memory and database connections. Missing or overloaded generators and bursts outside two seconds make affected capacity claims inconclusive.
- Stop at sustained >5% failures, >10-second browsing p95 for two minutes, repeated readiness failures, ≥85% database connections, or the cost stop. No first-attempt failure is hidden by a retry.

Output is `report.md`, `report.html`, `summary.json`, per-second CSV and SVG burst charts, sanitized event records, screenshots, version/scaling snapshots, Azure metrics, baseline/recovery samples and cleanup status. The GitHub artifact retains sanitized evidence for fourteen days. Actual benchmark results will be presented separately, after the approved run.

A pass supports this specific live browsing/isolated signup workload. It cannot establish complete production email delivery, production signup IP limits, 1,000 physical-device performance or submission capacity.

## Local checks and manual CI

Use Node 24:

```sh
npm ci --prefix scripts/loadtest/visitor-signup --ignore-scripts
npm run check --prefix scripts/loadtest/visitor-signup
npm test --prefix scripts/loadtest/visitor-signup
az bicep build --file scripts/loadtest/visitor-signup/infra/foundation.bicep
az bicep build --file scripts/loadtest/visitor-signup/infra/apps.bicep
```

The UI test skips unless `VISITOR_UI_FIXTURE_URL` points to the local nginx fixture; it mocks all API calls and blocks external connections. PR CI builds that fixture, installs Playwright Chromium and executes both Class 10 and Class 12 screen flows. Offline `k6 inspect --include-system-env-vars` validates the 980-session scenario without issuing traffic.

After approval and merging, dispatch **Visitor and signup load test** on `main`, operation `run`, approved `true`. Never dispatch the production deployment workflow for this test. If cleanup needs retrying, dispatch the dedicated workflow with operation `cleanup`, approved `true`, and the exact run ID from its artifact. Cleanup verifies ownership tags and refuses production or unrelated groups.

[Mailpit retention and runtime options](https://mailpit.axllent.org/docs/configuration/runtime-options/).
# Local generator and scoped access fallback

The local machine checked on 11 October has 10 CPU cores, 16 GiB RAM and approximately 62 GiB free disk. That is a candidate generator; it is not evidence that the burst can be delivered. Prefer a wired connection, mains power and sleep disabled. Calibrate the 980 protocol sessions together with the 20 browser sessions before replacing cloud generators. Do not stop unrelated containers or change Docker's memory allocation automatically. Local generation does not replace the isolated registration environment or establish production capacity.

If CI has Contributor access only to `matheo-prod`, an Owner can prepare a proposal with `bootstrap-access.py --ci-access <sanitized-ci-access.json> --plan <private-plan.json>`. This does not create resources or assign permissions. Review the principal, exact test resource group and Contributor scope before running the separate `--apply` action. It creates only an empty owned test group and grants that existing CI identity access only to the group. Use the resulting run identifier in the manual workflow. The workload verifies ownership and emptiness before deployment, then deletes the group during cleanup. Production and subscription role assignments are unchanged. Approval of a new permission grant must be obtained separately before applying this fallback.
