# Live visitor/signup load test (laptop generator)

Measures 1,000 students loading https://www.vedoraai.tech and completing signup against the live backend. Signup uses a default-off `LOADTEST_SIGNUP_SECRET` exception. It does not prove production email delivery or the public 5-request-per-minute IP limit.

```sh
export ALLOW_LIVE_VISITOR_SIGNUP=1
export VISITOR_RUN_DIR=/tmp/vedora-visitor-signup-$(date +%s)
node scripts/loadtest/visitor-signup/live/orchestrate.cjs
```

Artifacts stay in `VISITOR_RUN_DIR`. The public summary is `docs/visitor-signup-load-test-2026-10-11.md`.
