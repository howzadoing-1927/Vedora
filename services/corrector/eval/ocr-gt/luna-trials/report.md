# Luna retry, ten trials

Deployment `gpt-6-luna` only inside the trial process. Live OCR stays `gpt-5.4-mini`. The saved Sol setup is `best-sol-pack/` (sol-5, medium reasoning, preprocessed page, long edge 2048). None of these ten trials replaced it.

Comparison is the ink on Student 10 and Differential Solution Better. A copied mistake is a correct reading. Answering the question is a miss.

## Student 10

The page has `B - 242`, `D - 22`, `B - 5,000`, the neighbouring-number sentence, `B-` with `2,000` struck and `200` live, `82-91`, `a) 18` with `5+4=9` struck and `1+8=9` live, `4000, 6000` plus a struck label and `b) 1000`, part `b)` with `find` struck and the plaindromes sentence, then the subtraction `3579`, `-9357`, `4122`, and an empty `Ans 11`.

| Trial | Change from the previous miss | What happened |
|---|---|---|
| 1 | Sol prompt, full question text | Q1–Q3 match. Later answers are solved: “200 pages”, a supercell reason, `1000, 2000, 3000`, and `9753 - 3579 = 4174`. |
| 2 | Question text removed, plus a do-not-solve line | Q1 becomes `[unclear]`. Q10 becomes `857`, `-257`, `400`. |
| 3 | Full question text again, plus one do-not-replace paragraph | Q1–Q3 match again. Q9–Q10 are still the question’s own examples (`7337`, `9753`, `3579`). |
| 4 | Question numbers only | Almost every answer is `[unclear]`. |
| 5 | Same prompt as trial 1, image sent before the text | Q1–Q3 match. Q10 is still `9753`, `3579`, `6174`. |
| 6 | Same prompt as trial 1, reasoning off | Q1–Q3 match. Q6 is `82 - 9`. Q10 is `3579`, `-9753`, `4322`. |
| 7 | The mini forensic prompt | Drops `242` and `22`. Q10 is missing. |
| 8 | Sol prompt, page cut into three overlapping bands | Q1–Q3 match. One band strikes `200` and leaves `200`. Q10 is still `9753` and `3579`. The bottom band reads `859 - 857 = 412`. |
| 9 | Same bands, question wording removed | Q1 loses `242`. Q3 becomes `6,000`. The subtraction becomes `657 - 335`. |
| 10 | Short copy-only prompt, full page, question text kept | Q10’s second row `9357` and result `4122` appear. The top row is `957`. Q1–Q8 are scrambled, including `2000 pages`. |

No trial has `82-91`, the `2,000` strike with live `200`, `5+4=9` struck beside `1+8=9`, `4000, 6000`, the struck `find`, or the full subtraction `3579 / 9357 / 4122`.

## Differential Solution Better

Sol’s saved reading keeps the cancellation strokes and misses the page-3 `D.B.S` heading. Luna never wrote `D.B.S` or a real cancellation stroke on this sheet.

With the question text, Luna simplifies the working: the Q1 quotient loses its strikes and becomes `tan t`, and Q2 collapses to `y = 1`, `dy/dx = 0`. Later pages are either `[unclear]` or a fresh solution of a different question. Bands made the dense pages more unclear. The short prompt put the same logarithm solution on several pages and added “Hence Q.E.D”.

## Kept

Nothing from Luna. `gpt-6.1-sol` with `best-sol-pack/PROMPT.txt` remains the experimental setup. `gpt-5.4-mini` remains the live OCR deployment.
