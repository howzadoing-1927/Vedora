# Differential Solution Better, gpt-6.1-sol against mini

Sol was run on the eight-page PDF with the sol-5 prompt. Mini is the saved finish-line transcription already checked against the page. A line is a miss only when it disagrees with the ink.

The output is `services/corrector/eval/ocr-gt/sol-better/DifferentialSolutionBetter+OCR.md`.

## Where Sol is closer than mini

- Question 1. The factors `3a`, both exponents `2`, `cos t`, and `sin t` in the `dy/dx` quotient are struck. Sol marks them. Mini leaves them live. The reference had left them live too; it now has those strokes.
- Question 3. Mini read the because-sign as `c::`. Sol wrote `\because`.
- Question 4, the cancelled line. The strokes are through the letter `b` in each `bx`. The exponent `2` and the leading denominator `x` are live. Sol marks the two `b`s. Mini writes the line with no strokes. The reference had struck `bx`, the `2`, and that `x`; it now matches Sol.
- Question 5, page 5. The `x` in `2x` and the exponent `2` are struck, as are the `y` and the exponent `2` on the `dy/dt` line. Sol marks them. Mini leaves them live. The reference now has the `x` and the exponent `2` as well.
- Question 5, page 6. Mini split the crossed-out stacked fraction into two live lines. Sol kept it as one fraction and marked the strokes, then kept `dy/dx = -y/x`.
- Question 6, page 7. Mini left `(y-b)^2` outside the first fraction, split the long quotient, and wrote cancelled factors as live. Sol keeps the quotient and the strokes.
- Question 7. Mini left both `y`s live in the unsimplified `dx/dy`. Sol strikes them.

## The one Sol miss

Question 4, page 3. `D.B.S` is on its own line between `y/x = log x - log(a+bx)` and the wide derivative. Sol does not write it. Mini does. The reference keeps it.

Sol does read this abbreviation elsewhere on the same sheet: `D. B S` on question 3 of this page, and `D.B.S` plus `Again D.B.S` on question 6. The prompt already says to include every line. Nothing in it tells the model to drop `D.B.S`. This heading is the short label sitting directly above the equation it names, and Sol wrote that equation without the label. It is not a faint mark and not a rule in the prompt.

Sol's page 4 also begins at "Mult. both sides by `x^2`" and does not contain `Again D.B.S` or the two cancelled second-derivative lines above it. Those lines are still in the reference because they are on the page.

## Where both match

Questions 2 and the algebra of question 3 match the page in both. The `1/x - b/(a+bx)` line on page 3 is in both transcriptions and was missing from the earlier reference; it stays, because it is on the page.
