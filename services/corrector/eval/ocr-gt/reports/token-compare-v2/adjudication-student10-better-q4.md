# Image comparison: Student 10 and Better question 4

Looked at the page images. A row is a confirmed OCR miss only when the transcription disagrees with the ink. A faithfully copied wrong answer is a correct reading. The token report's leftover alignment sometimes slides a later number onto an earlier hyphen, so those rows are named here as alignment, not as a second miss.

Sol was not run on Differential Solution Better. That sheet is mini against the ground truth only.

## Student 10

The sheet is one page.

| Question | On the page | Call |
| --- | --- | --- |
| 1 | `Ans-1) B - 242` | The option and the number match in mini and in Sol. The hyphen is on the page. The ground truth left it out. The report row `242` versus `-` is the leftover alignment putting the number opposite that hyphen. Not an OCR miss. |
| 2 | `Ans-2) D - 22` | Same as question 1. Option D and 22 match in both transcriptions. |
| 3 | `Ans-3) B - 5,000` | Mini confirmed miss: the option is B, mini wrote 3. The number is 5,000, mini wrote 6,000. Sol has B and 5,000. Sol's report row `5,000` versus `-` is the same hyphen alignment, not a missed number. |
| 4 | `Ans-4) B-` and then "greater than its neighboring number" | Mini confirmed miss: the option is B, mini wrote 3. Sol has B. The close crop of the word reads `neighboring`, without a u. Mini spells it that way. The ground truth and Sol spell `neighbouring`. The u is not clear enough to call mini wrong. Spelling stays ambiguous. |
| 5 | `B-`, then `2,000` with a stroke through it, then live `200` | Mini and Sol both keep the stroke and the live 200. No report row. Both match the ink. |
| 6 | `82-91` | Mini confirmed miss: the last digit 1 is absent, so the line reads 82 and 9. Sol has `82-91`. |
| 7 | `a) 18`, then `b)` with `5+4=9` struck and `1+8=9` live | Mini confirmed miss: the part letter `a` is absent. The strike and `1+8=9` are in both transcriptions. Sol keeps the `a`. |
| 8 | `a) 4000, 6000`, then a struck `Ans 9)` before `b) 1000` | The struck `Ans 9)` is on the page. The ground truth omitted it and filed `1000` as question 8 part b. Sol copied the struck label. Mini omitted it. Sol did not invent that label. |
| 9 | `b) [STRIKE]find[ENDSTRIKE] write any two 3-digit plaindromes` | The stroke is on `find`. The ground truth had left it live; that reference is now `[STRIKE]find[ENDSTRIKE]`. Sol's strike matches the page. The word on the page is spelled `plaindromes`. The ground truth still says `palindromes`, which is a separate spelling difference and was not changed. Mini wrote `palindromes` and part `a` instead of `b`. Mini confirmed miss: the part letter is `b`. |
| 10 | `3579`, then `-9357`, a line underneath, then `4122` | Mini matches the three numbers. Sol confirmed miss: the top number is read as `9579` and the subtracted number as an unclear `357`. The line under the subtraction is on the page. |
| 11 | `Ans 11` and nothing after it | Mini confirmed miss: the label is absent. Sol transcribed `Ans 11` as question 11. The ground truth tagged the same label `q=?`. |

Student 10, confirmed and kept separate from alignment:

- Mini misses: question 3 option and number, question 4 option, question 6 final 1, question 7 part `a`, question 9 part `b`, question 11 label.
- Sol misses: question 10, both numbers in the subtraction. The strike on `find` matches the page.
- Sol matches the ink where mini misses the option letters, `5,000`, `82-91`, the part letter `a`, and the strike on `find`.

## Differential Solution Better, question 4

Pages 3 and 4. The report lists 27 token rows. Several of those rows pair a fraction with `B` or a heading with `D`. That is leftover alignment after the long runs are removed. It is not 27 separate readings. What the ink shows:

On page 3, after `D.B.S`, there are two lines.

- `(x dy/dx - y) / x^2 = 1/x - b/(a+bx)`. This line is on the page. The ground truth does not have it. Mini does. Mini read a line the editor left out.
- The next line has strokes through the exponent `2`, through both `bx` terms, and through the `x` in `x(a+bx)`. Mini wrote that line without the strokes, as `x^2` and `a+bx - bx` over `x(a+bx)`. Confirmed mini miss: the cancellations are absent.

On page 4 the ink continues:

- `x dy/dx - y = ax/(a+bx)`, marked (1).
- `Again D.B.S`.
- Two second-derivative lines, with strokes through the two `dy/dx` terms on the first and through `abx` terms on the second.
- Then "mult. both sides by x^2" and the three lines that follow.

Mini's question 4 on this page begins at "Mult. both sides by x^2". The result line, `Again D.B.S`, and the two cancelled second-derivative lines are absent. Confirmed mini miss: those lines were dropped. The three lines after "mult. both sides" are present.

`dy/dx` written with a slash and `\frac{dy}{dx}` are the same reading under the repaired tokenizer. They are not part of this miss.

## Not looked at yet

Student 4, Student 26, Class 10, Differential Solution Worse, and the other Better questions. The token report still has those rows. They have not been checked against the page.
