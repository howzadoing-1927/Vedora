# Class 6 corrector accuracy fixture

Golden extract and scores from the local **Test corrector** run on Class 6 Maths (`corrector-test-class`). Use this when changing the corrector so another developer can compare new marks to this baseline.

- `extracted-paper.json` — published extract only: **10 questions, 17 marks**. No question-paper PDF, no base64, no blob URLs.
- `expected-marks.json` — this run’s totals (and per-question marks). Fail a student when `|new − expected| > 1.5`.

Answer PDFs are **not** in git. Keep them locally as:

`OS_CorrectorTest/Student1_Corrector.pdf` … `Student28_Corrector.pdf`

## Commands

```bash
unset DATABASE_URL KB_DATABASE_URL DIRECT_URL
npm run db:seed:corrector-test
npm run corrector:eval-class6
```

Eval is mark-only: it loads `extracted-paper.json` onto a new published assignment, submits the 28 local PDFs, then prints a table and writes `services/corrector/tmp_e2e/class6-eval/report.json`. It does **not** re-extract the question paper.

Refresh goldens after a trusted run:

```bash
unset DATABASE_URL KB_DATABASE_URL DIRECT_URL
npm run corrector:snapshot-class6
```
