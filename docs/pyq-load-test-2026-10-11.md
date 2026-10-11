# Vedora live PYQ load test — inconclusive

The test **does not establish capacity for 1,000 simultaneous students**. Increased traffic stopped during the 50-student ramp because repeated logins timed out without an HTTP response. The owner subsequently requested stopping and reporting the inconclusive result; no independent Azure generator was created.

There is also a confirmed grading failure: a single complete-paper submission failed with `terminated` after 7½ minutes. Resolve and retest that failure before claiming reliable full-paper grading.

## Scope and versions

- Website: https://www.vedoraai.tech. The published API client points to the backend below; its deployed JavaScript configuration was inspected.
- Backend: `mathema-backend.braverock-7d18cf09.centralindia.azurecontainerapps.io`, revision `mathema-backend--security-pyq-20261011`, image digest `8ac897d5ba9e7f58ea6fc2917790b4c0ba873f9afbb3750206ca9f181cc6ee90`.
- Corrector: `mathema-corrector--0000073`.
- Backend scaling: 1–5 replicas, 1 CPU/2 GiB each; HTTP scaling threshold 20 concurrent requests. Corrector: 1–3 replicas, 1.25 CPU/2.5 GiB each; threshold three concurrent requests.
- PostgreSQL connection cap: 50. During the captured ramp, database connections stayed around 19–21.
- These versions and scaling settings were not changed by this test. Azure revision records confirm the backend security release was created at **04:09:37 IST on 11 October 2026**, before this load test, and remains healthy with 100% of backend traffic. Pending frontend diagram fixes were not published; the backend release is separate from any frontend deployment dashboard entry. Attribution of the deployment the owner saw under Prakhar’s name has not been verified.
- Run ID: `pyq-20261010230730179-beda31`. The measured ramp ran **05:00:42–05:04:30 IST on 11 October 2026**. Preparation, diagnostics and isolated grading checks occurred before and after that interval.

## Preparation and small functional checks

Created 1,000 disposable individual students, evenly split between classes 10 and 12, plus five browser students. Each had a distinct password and device/session identity. Bulk account creation intentionally bypassed public signup; it is not evidence of signup capacity.

Three fresh Gmail-alias signups completed real email verification, onboarding and PYQ access successfully. Email-provider acknowledgement took approximately 10.2, 3.6 and 6.6 seconds. Human-assisted verification took several minutes; **precise inbox delivery time was not independently measured**. Bulk signup and 1,000 concurrent fresh signups remain untested.

Prepared five-question quizzes and complete 38-question board-paper answer fixtures from existing PYQs. Short PDFs were one page; complete PDFs were nine pages. JPEGs were synthetic photographs of typeset answer sheets, rather than handwritten or actual camera photographs. They establish the image-upload path only.

## Browsing and authentication

Raw request samples recorded **89 password-login attempts, including 40 timeouts** (44.9%). Forty-nine distinct students authenticated successfully; 48 distinct students made browsing requests before the stop. All 472 measured browsing requests returned valid expected responses. This successful subset does not offset the login failures or prove sustained concurrency.

| Workload | Outcome | Evidence |
|---|---|---|
| 10-student stage | Failed authentication criterion | 12 login attempts, two timeouts; 125 hold-period browsing requests with no failures |
| 50-student stage | Failed observed authentication criterion; capacity inconclusive | Partial stage only; 77 login attempts, 38 timeouts; 192 hold-period browsing requests from 48 students with no failures |
| 100 / 250 / 500 / 1,000 students | Untested | Ramp stopped before these stages |
| Highest concurrency passing all criteria | Not established | No completed workload met the full login, latency and duration requirements |

The failure cause remains unresolved. A later diagnostic with **50 logins and five requests at once passed**, with p95 719 ms. This does not establish 50 simultaneous active students or identify the earlier timeouts as solely a generator problem. Backend CPU averaged roughly 0.04–0.08 cores during the relevant minute samples; database connections were well below exhaustion. Those observations do not exclude an ingress, connection or dependency issue.

Five isolated actual browser contexts were exercised. Four completed login, catalogue, chapter selection, question/diagram and custom-upload-screen checks. One probe could not validate its diagram images. Successful probes included desktop and 390-pixel mobile viewports. Browser upload/progress/completed-report checks, token-refresh coverage under peak traffic and peak-load navigation remain untested.

**Latency limitation:** the interrupted ramp initially recorded k6 HTTP duration, excluding connection setup. Those numbers cannot certify the requested end-to-end p95/p99 thresholds. The harness was corrected to include connection setup for future runs and to stop on sustained login failures as well as browsing failures. No subsequent capacity run used those corrections.

## Grading

These were sequential, isolated fixture calibrations, not concurrent grading batches.

| Fixture | Upload acknowledgement | Terminal outcome | Completion time |
|---|---:|---|---:|
| Class 10, five correct answers, PDF | 1.945 s | Passed: readable report, 5/5 | 88.0 s |
| Class 12, one known incorrect answer, JPEG | 0.963 s | Passed: readable report, 4/5 | 87.1 s |
| Class 10, full 38-question paper, nine-page PDF | 1.861 s | Failed: `terminated`; no completed report | 450.9 s |

The full paper reached 37 of 38 marked questions before failure. Backend logs confirm the corrector marking connection terminated. Sampled corrector metrics showed one replica, zero recorded restarts, memory around 250–271 MiB and maximum CPU around 0.30 cores. No resource-exhaustion cause was established. Further investigation should distinguish a stalled final marking call from a stream/idle timeout or other connection termination; these are hypotheses, not diagnosed causes.

Short batches of 10, 25 and 50 and full-paper batches of five and ten were **untested**. No grading-concurrency limit was established. A passing isolated short quiz does not demonstrate grading capacity for groups of students.

## Integrity, cost and recovery

All three accepted test submissions were reconciled against their owning accounts. Two had completed reports; one had a recorded failure. There were no missing or untracked submissions and no pending test attempts. Another test student received HTTP 404 for each attempt; ownership checks all matched. All 32 shared paper catalogues remained unchanged, and a student answer-key update request received HTTP 403.

Observed Azure AI metrics for the account-wide calibration window contained approximately 357,628 GPT-5-mini input / 167,766 output tokens and 80,270 GPT-5.4-mini input / 85,979 output tokens. Applying official Azure retail rates, with the higher GPT-5-mini priority prices used as a conservative estimate, gives **about ₹117 in observed AI usage**. This is an estimate, not an invoice: the window may include unrelated traffic and delayed metrics. Infrastructure charges are separate. No large grading batch or generator-VM spending was committed. The ₹2,000 budget was not approached by the observed work. Price evidence was retained from the [Azure Retail Prices API](https://prices.azure.com/api/retail/prices).

Low-load responsiveness recovered sufficiently for the later 50-login diagnostic and integrity reads to succeed. Recovery while a large grading batch survives scale-down was **untested**, because no large batch or scale-out occurred.

Cleanup is complete. Final verification found **zero remaining run-owned accounts, attempts or uploaded files**, covering all 1,008 disposable account identities. Azure independently returned no temporary `PyqLoadTest20261011` firewall rule. The supplied mailbox owner’s existing account was excluded. Disposable credentials and signup codes were removed. Evidence: `cleanup-data.json` and `cleanup.json` in the private run directory. Production settings were retained.

## Harness validation and evidence

Added `scripts/loadtest/pyq/` with account preparation, manual signup verification, rendered fixtures, k6 browsing, actual-browser probes, grading tracking, monitoring, ownership checks and guarded cleanup. Local smoke checks exercised all five browsing actions, distinct logins and own-account validation; a 1,000-identity local initialization check also passed. Local checks do not establish live capacity.

An earlier initialization attempted to load the full catalogue into every virtual user and overloaded the generator before measured browsing. It was stopped and replaced with a small routing catalogue. A subsequent validation preflight incorrectly classified successful HTTP 201 custom selections; that validator was corrected and those measurements excluded. These preflights are not service-capacity failures.

Private raw evidence is retained at `/private/tmp/vedora-pyq-load-20261011/`, including request samples, browser screenshots, individual reports, Azure metrics/logs, integrity checks and cleanup confirmation. Disposable credentials and signup codes are removed during cleanup. The run's stopped result and corrected harness must not be represented as a successful 1,000-student test.
