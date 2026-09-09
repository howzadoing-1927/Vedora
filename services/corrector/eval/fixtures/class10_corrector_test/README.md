# Class 10 corrector accuracy fixture

Golden extract from the local **Class 10 board** paper on Class 10 Maths (`corrector-test-class-10`). One student sheet. The corrector scored **77/80** on this run; the expected total is **80/80** (full marks). Fail when `|new − 80| > 1.5`.

- `extracted-paper.json` — published extract: **38 questions, 80 marks**. No question-paper PDF, no base64.
- `expected-marks.json` — golden **80/80**. `aiMarksScored` is 77 from this run.

Answer PDF is **not** in git. Keep it locally as one of:

`OS_CorrectorTest/Class10_Student_Answer.pdf`  
`OS_CorrectorTest/Class 10 Student Answer.pdf`

## Commands

```bash
unset DATABASE_URL KB_DATABASE_URL DIRECT_URL
npm run db:seed:corrector-test
npm run corrector:eval-class10
```

Eval is mark-only: it loads `extracted-paper.json` onto a new published assignment, submits the one local PDF, then writes `services/corrector/tmp_e2e/class10-eval/report.json`. It does **not** re-extract the question paper.

Refresh the extract after a trusted publish (golden total stays 80):

```bash
unset DATABASE_URL KB_DATABASE_URL DIRECT_URL
npm run corrector:snapshot-class10
```
