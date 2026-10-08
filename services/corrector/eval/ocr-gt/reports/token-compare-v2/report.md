# Token comparison after the comparator repair

Comparator `token-compare-2`. Reference corrections `reference-corrections-1`.

This is a correction to the measurement. A shorter difference list means the old tokenizer was wrong about those spans. It does not mean the OCR read the page better. No new OCR was run.

Compared: human ground truth in `pairs/`, the fresh mini transcriptions in `raw-ocr-mini-finish/`, and the best Sol run in `raw-ocr-sol-5/`.

## Reference correction

- `y^[STRIKE]2[ENDSTRIKE]` → `y^{[STRIKE]2[ENDSTRIKE]}` on DifferentialSolutionBetter page 5.
  On the page the exponent 2 is crossed out. The human transcription kept that struck 2, but wrote the superscript without braces, so a TeX reader binds ^ to the following bracket. The braces only mark the exponent boundary. The struck 2, the struck coefficient y, and the rest of the line stay as transcribed. This line is not inside a [TEXT] block, so it is uncovered student text and is not attached to question 5.

That page 5 line sits outside `[TEXT q=5]`. It is reported as uncovered student text and is not attached to question 5.

## mini-finish

### amit-sir / DifferentialSolutionBetter

Uncovered reference text (578 characters), not assigned to a question: {l} 05\\ x = \sqrt{a^{sin^-1 t}} \qquad y = \sqrt{a^{cos^-1 t}}\\ S.B.S\\ x^2 = a^{sin^-1 t} -(1)\\ 2x\frac{dx}{dt} = a^{sin^-1 t}\ loga . \frac{1}{\sqrt{1-t^2}}\\ 2x\frac{dx}{dt} = \frac{x^2 loga}{\sqrt{1-t^2}}\ (\text{using eq. }(1))\\ \f

- Question 1: trial tokenizer 14 differences (different); repaired tokenizer 4 differences, 0 unresolved (different).
  dy/dx was three tokens and \frac{dy}{dx} was one. Both are now one fraction, while dy/dx and dy/dt stay different.
- Question 2: trial tokenizer 3 differences (different); repaired tokenizer 0 differences, 0 unresolved (equivalent).
- Question 3: trial tokenizer 9 differences (different); repaired tokenizer 10 differences, 0 unresolved (different).
- Question 4: trial tokenizer 69 differences (different); repaired tokenizer 27 differences, 0 unresolved (different).
  Dotted headings such as D.B.S were split into the letters d, b, and s. They are one heading token now, and D.B.S stays different from S.B.S.
  dy/dx was three tokens and \frac{dy}{dx} was one. Both are now one fraction, while dy/dx and dy/dt stay different.
  A \frac the old tokenizer could not read became the word frac. That span is now either a fraction or an unresolved parse, not a word.
  A pipeline line File N: …-preprocessed.png was counted as student words. That line is removed before tokenization.
- Question 6: trial tokenizer 83 differences (different); repaired tokenizer 36 differences, 0 unresolved (different).
  Dotted headings such as D.B.S were split into the letters d, b, and s. They are one heading token now, and D.B.S stays different from S.B.S.
  dy/dx was three tokens and \frac{dy}{dx} was one. Both are now one fraction, while dy/dx and dy/dt stay different.
  A \frac the old tokenizer could not read became the word frac. That span is now either a fraction or an unresolved parse, not a word.
- Question 7: trial tokenizer 12 differences (different); repaired tokenizer 1 differences, 0 unresolved (different).
  dy/dx was three tokens and \frac{dy}{dx} was one. Both are now one fraction, while dy/dx and dy/dt stay different.
  A \frac the old tokenizer could not read became the word frac. That span is now either a fraction or an unresolved parse, not a word.

Remaining confirmed differences and unresolved spans:

- Question 1 (different, paired): 4 differences, 0 unresolved.
  - wrong: `tan 3 \pi/4` versus `\tan`
  - wrong: `tan \pi/4` versus `\frac{3\pi}{4}`
  - invented: `` versus `\tan`
  - invented: `` versus `\frac{\pi}{4}`
- Question 3 (different, paired): 10 differences, 0 unresolved.
  - wrong: `y` versus `\neq`
  - wrong: `x` versus `y`
  - wrong: `+` versus `-`
  - wrong: `y` versus `\frac{x}{1+x}`
  - wrong: `+` versus `D`
  - wrong: `xy` versus `B`
  - wrong: `=` versus `s`
  - missing: `0` versus ``
  - missing: `\frac{-x}{1+x}` versus ``
  - missing: `D.B.s` versus ``
- Question 4 (different, paired): 27 differences, 0 unresolved.
  - wrong: `D.B.s` versus `D`
  - wrong: `\frac{x\frac{dy}{dx}-y}{x^{[STRIKE]2[ENDSTRIKE]}}` versus `B`
  - wrong: `=` versus `s`
  - wrong: `\frac{a+[STRIKE]bx[ENDSTRIKE]-[STRIKE]bx[ENDSTRIKE]}{[STRIKE]x[ENDSTRIKE](a+bx)}` versus `\frac{xdy/dx - y}{x^2}`
  - wrong: `x` versus `=`
  - wrong: `\frac{dy}{dx}` versus `\frac{1}{x}`
  - wrong: `y` versus `\frac{b}{a+bx}`
  - wrong: `=` versus `\frac{xdy/dx - y}{x^2}`
  - wrong: `\frac{ax}{a+bx}` versus `=`
  - wrong: `Again` versus `\frac{a+bx - bx}{x(a+bx)}`
  - missing: `D.B.S` versus ``
  - missing: `TEXT` versus ``
  - 15 further differences are in the JSON report.
- Question 5 (different, paired): 126 differences, 0 unresolved.
  - wrong: `\frac{\frac{-y[STRIKE]\log a[ENDSTRIKE]}{[STRIKE]2\sqrt{1-t^{2}}[ENDSTRIKE]}}{\frac{x[STRIKE]\log a[ENDSTRIKE]}{[STRIKE]2\sqrt{1-t^{2}}[ENDSTRIKE]}}` versus `05`
  - invented: `` versus `x`
  - invented: `` versus `=`
  - invented: `` versus `\sqrt`
  - invented: `` versus `a`
  - invented: `` versus `^`
  - invented: `` versus `\sin`
  - invented: `` versus `^`
  - invented: `` versus `-`
  - invented: `` versus `1`
  - invented: `` versus `t`
  - invented: `` versus `y`
  - 114 further differences are in the JSON report.
  Many invented tokens are writing the ground truth left outside a question tag. The comparator does not attach that writing to this question. Those rows are not separate misreadings of ink that the reference tagged here.
- Question 6 (different, paired): 36 differences, 0 unresolved.
  - wrong: `\frac{[(y-b)+\frac{(x-a)^{2}}{y-b}]}{(y-b)^{2}}` versus `\frac{(y-b)+(x-a)^2}{(y-b)}`
  - wrong: `using Eq 2 d ^ 2 y/dx ^ 2` versus `using`
  - wrong: `\frac{[1+(\frac{dy}{dx})^2]^{3/2}}
{\frac{d^2y}{dx^2}}` versus `eq`
  - wrong: `=` versus `2`
  - wrong: `\frac{[1+\frac{(x-a)^2}{(y-b)^2}]^{3/2}}
{-\frac{c^2}{(y-b)^3}}` versus `y`
  - wrong: `=` versus `-`
  - wrong: `\frac{
[\frac{(y-b)^2+(x-a)^2}{(y-b)^2}]^{3/2}
}{
-\frac{c^2}{(y-b)^3}
}` versus `b`
  - wrong: `6` versus `^`
  - wrong: `pt` versus `2`
  - wrong: `=` versus `\frac{d^2y}{dx^2}`
  - wrong: `\frac{
[
\frac{c^{[STRIKE]2[ENDSTRIKE]}}
{(y-b)^{[STRIKE]2[ENDSTRIKE]}}
]^{3/[STRIKE]2[ENDSTRIKE]}
}{
-\frac{c^2}{(y-b)^{[STRIKE]3[ENDSTRIKE]}}
}` versus `1`
  - wrong: `=` versus `+`
  - 24 further differences are in the JSON report.
  Many invented tokens are writing the ground truth left outside a question tag. The comparator does not attach that writing to this question. Those rows are not separate misreadings of ink that the reference tagged here.
- Question 7 (different, paired): 1 differences, 0 unresolved.
  - wrong: `\frac{\log y - [STRIKE]y[ENDSTRIKE].1/[STRIKE]y[ENDSTRIKE]}{(\log y)^{2}}` versus `\frac{\log y - y\cdot 1/y}{(\log y)^2}`

### amit-sir / DifferentialSolutionWorse

Uncovered reference text (901 characters), not assigned to a question: \frac{x}{2\sqrt{1+y}}\frac{dy}{dx}+\sqrt{1+y}+\frac{y}{2\sqrt{1+x}}+\sqrt{1+x}\frac{dy}{dx}=0 \frac{dy}{dx}[\frac{x}{2\sqrt{1+y}}+\sqrt{1+x}]=-\sqrt{1+y}-\frac{y}{2\sqrt{1+x}} \frac{dy}{dx}[\frac{x+2\sqrt{1+x}\sqrt{1+y}}{2\sqrt{1+y}}]=\frac

- Question 1: trial tokenizer 53 differences (different); repaired tokenizer 58 differences, 0 unresolved (different).
  dy/dx was three tokens and \frac{dy}{dx} was one. Both are now one fraction, while dy/dx and dy/dt stay different.
  A \frac the old tokenizer could not read became the word frac. That span is now either a fraction or an unresolved parse, not a word.
- Question 2: trial tokenizer 28 differences (different); repaired tokenizer 7 differences, 0 unresolved (different).
  Dotted headings such as D.B.S were split into the letters d, b, and s. They are one heading token now, and D.B.S stays different from S.B.S.
  dy/dx was three tokens and \frac{dy}{dx} was one. Both are now one fraction, while dy/dx and dy/dt stay different.
  A \frac the old tokenizer could not read became the word frac. That span is now either a fraction or an unresolved parse, not a word.
- Question 3: trial tokenizer 72 differences (different); repaired tokenizer 42 differences, 0 unresolved (different).
  Dotted headings such as D.B.S were split into the letters d, b, and s. They are one heading token now, and D.B.S stays different from S.B.S.
  dy/dx was three tokens and \frac{dy}{dx} was one. Both are now one fraction, while dy/dx and dy/dt stay different.
- Question 4: missing_on_ref. Status different.
- Question 5: trial tokenizer 137 differences (different); repaired tokenizer 70 differences, 0 unresolved (different).
  dy/dx was three tokens and \frac{dy}{dx} was one. Both are now one fraction, while dy/dx and dy/dt stay different.
  A \frac the old tokenizer could not read became the word frac. That span is now either a fraction or an unresolved parse, not a word.
- Question 6: missing_on_pred. Status different.
- Question 7: trial tokenizer 16 differences (different); repaired tokenizer 19 differences, 0 unresolved (different).
  A \frac the old tokenizer could not read became the word frac. That span is now either a fraction or an unresolved parse, not a word.
- Question ?: trial tokenizer 9 differences (different); repaired tokenizer 8 differences, 0 unresolved (different).
  dy/dx was three tokens and \frac{dy}{dx} was one. Both are now one fraction, while dy/dx and dy/dt stay different.

Remaining confirmed differences and unresolved spans:

- Question 1 (different, paired): 58 differences, 0 unresolved.
  - wrong: `a` versus `a \sin ^ 3 t D B S O B S dx/dt`
  - wrong: `\sin` versus `3 a cos ^ 2 t sin t 1 dy/dt`
  - wrong: `^` versus `=`
  - wrong: `3` versus `3 a sin ^ 2 t - cos t dy/dt`
  - wrong: `t` versus `3 a sin ^ 2 t cos t 2 dividing 2 by 1 dy/dt/dx/dt`
  - wrong: `D` versus `3 a sin ^ 2 t cos t/3`
  - wrong: `B` versus `a cos ^ 2 t sin t dy/dx`
  - wrong: `S` versus `=`
  - wrong: `O` versus `-`
  - wrong: `B` versus `sin t/cos`
  - wrong: `S` versus `t`
  - wrong: `\frac{dx}{dt}` versus `3 π/4`
  - 46 further differences are in the JSON report.
- Question 2 (different, paired): 7 differences, 0 unresolved.
  - wrong: `To` versus `To find dy/dx`
  - wrong: `Find` versus `\frac{1}{1 + \frac{x^c}{x^a} + \frac{x^b}{x^a}}`
  - wrong: `\frac{dy}{dx}` versus `\frac{x^a + x^b + x^c}{x^a + x^b + x^c}`
  - wrong: `\frac{1}{1+\frac{x^b}{x^a}+\frac{x^c}{x^a}}` versus `b`
  - missing: `\frac{[STRIKE]x^a+x^b+x^c[ENDSTRIKE]}{[STRIKE]x^a+x^b+x^c[ENDSTRIKE]}` versus ``
  - missing: `SELECTED` versus ``
  - missing: `b` versus ``
- Question 3 (different, paired): 42 differences, 0 unresolved.
  - wrong: `0` versus `0 y \ne 0 To show dy/dx`
  - wrong: `To` versus `=`
  - wrong: `show` versus `-`
  - wrong: `u` versus `u`
  - wrong: `+` versus `+`
  - wrong: `v` versus `v`
  - wrong: `=` versus `=`
  - wrong: `0` versus `0`
  - wrong: `write` versus `D.B.S`
  - wrong: `u` versus `dx`
  - wrong: `=` versus `dy`
  - wrong: `x` versus `0 x d \sqrt 1 + y/dx`
  - 30 further differences are in the JSON report.
- Question 4 (different, missing_on_ref): 1 differences, 0 unresolved.
  - invented_question: `` versus `Q4 Given y=x\log(\frac{x}{a+bx})
To prove x^{3}\frac{d^{2}y}{dx^{2}}=(x\frac{dy}{dx}-y)^{2}
sol
y=x\log(\frac{x}{a+bx})
y=x[\log\{\frac{x}{a-bx}\}]
. D.B.S wit x
\frac{dy}{dx}=x\cdot \frac{d[\log x-\log(a-bx)]}{dx}
+ (\log x-\log(a-bx))\frac{dx}{dx}
\frac{dy}{dx}=x\cdot \frac{1}{x}-x\cdot \frac{1}{a-bx}\cdot(-b)
+ (\log x-\log(a-bx))`
- Question 5 (different, paired): 70 differences, 0 unresolved.
  - wrong: `\cdot` versus `\frac{log a}{2\sqrt{a^{\sin^{-1} t}} . (a^{\sin^{-1} t})^{-1}}`
  - wrong: `\cdot` versus `\frac{log a}{2.(a^{\sin^{-1} t})^{\frac{3}{2}}}`
  - wrong: `\cdot` versus `\frac{1}{\sqrt{1-x^2}}`
  - wrong: `\cdot` versus `\frac{dx}{dt}`
  - wrong: `\frac{\log a}{2\sqrt{a^{\sin^{-1} t}}\cdot(a^{\sin^{-1} t})^{-1}}` versus `=`
  - wrong: `\frac{\log a}{2\cdot(a^{\sin^{-1} t})^{3/2}}` versus `\frac{log a}{2.(a^{\sin^{-1} t})\sqrt{a^{\sin^{-1} t}}}`
  - wrong: `D` versus `1`
  - wrong: `B` versus `D.B.S`
  - wrong: `S` versus `-`
  - wrong: `\cdot` versus `log a/2`
  - wrong: `\cdot` versus `a`
  - wrong: `\frac{\log a}{2.(a^{\cos^{-1}t})^{3/2}}` versus `^`
  - 58 further differences are in the JSON report.
  Many invented tokens are writing the ground truth left outside a question tag. The comparator does not attach that writing to this question. Those rows are not separate misreadings of ink that the reference tagged here.
- Question 6 (different, missing_on_pred): 1 differences, 0 unresolved.
  - missing_question: `6 Given (x-a)^2 + (y-b)^2 = c^2
To prove. \frac{[1 + (\frac{dy}{dx})^2]^{3/2}}{\frac{d^2y}{dx^2}} is constant Z
independent of
a & b
n
(x-a)^2 + (y-b)^2 = c^2
x^2 + a^2 - 2ax + y^2 + b^2 - 2by = c^2
[STRIKE]D.B.S with x[ENDSTRIKE]` versus ``
- Question 7 (different, paired): 19 differences, 0 unresolved.
  - wrong: `\frac{dx}{dy}` versus `7`
  - wrong: `\frac{1}{[STRIKE]e^y[ENDSTRIKE]}` versus `n`
  - wrong: `e` versus `\frac{dx}{dy}`
  - wrong: `^` versus `\frac{1}{e^{y}}`
  - wrong: `y` versus `\frac{de^{y}}{dy}`
  - wrong: `6` versus `\frac{1}{e^{y}}`
  - wrong: `pt` versus `\cdot`
  - wrong: `6` versus `e`
  - wrong: `pt` versus `^`
  - wrong: `6` versus `y`
  - wrong: `pt` versus `=`
  - wrong: `Reciprocating` versus `\frac{x}{y}`
  - 7 further differences are in the JSON report.
- Question ? (different, paired): 8 differences, 0 unresolved.
  - wrong: `2/6` versus `22/6`
  - wrong: `sharma` versus `Shauma`
  - wrong: `12` versus `12 th Test 1/2`
  - wrong: `th` versus `1`
  - wrong: `Test` versus `-`
  - wrong: `Date` versus `1/2`
  - wrong: `/` versus `2 Date 1/1`
  - missing: `/` versus ``

### board-topper / Class 10 Student Answer

Uncovered reference text (790 characters), not assigned to a question: &\text{Ans24. (a) } a\sec\theta + b\tan\theta = m - \text{eq(1)}\\ &\text{[STRIKE]squaring,[ENDSTRIKE]}\\ &b\sec\theta + a\tan\theta = n - \text{eq(2)}.\\ &\text{eq(1) squared,}\\ &(a\sec\theta + b\tan\theta)^2 = m^2\\ &a^2\sec^2\theta + b^

- Question 26: trial tokenizer 39 differences (different); repaired tokenizer 43 differences, 0 unresolved (different).
  dy/dx was three tokens and \frac{dy}{dx} was one. Both are now one fraction, while dy/dx and dy/dt stay different.
- Question 27: trial tokenizer 56 differences (different); repaired tokenizer 55 differences, 0 unresolved (different).
- Question 28: trial tokenizer 10 differences (different); repaired tokenizer 12 differences, 0 unresolved (different).
- Question 29: trial tokenizer 49 differences (different); repaired tokenizer 52 differences, 0 unresolved (different).
  dy/dx was three tokens and \frac{dy}{dx} was one. Both are now one fraction, while dy/dx and dy/dt stay different.
- Question 30: trial tokenizer 105 differences (different); repaired tokenizer 123 differences, 0 unresolved (different).
- Question 31: trial tokenizer 18 differences (different); repaired tokenizer 22 differences, 0 unresolved (different).
  Dotted headings such as D.B.S were split into the letters d, b, and s. They are one heading token now, and D.B.S stays different from S.B.S.
- Question 32: trial tokenizer 16 differences (different); repaired tokenizer 17 differences, 0 unresolved (different).
  dy/dx was three tokens and \frac{dy}{dx} was one. Both are now one fraction, while dy/dx and dy/dt stay different.
- Question 33: trial tokenizer 19 differences (different); repaired tokenizer 10 differences, 0 unresolved (different).
- Question 34: trial tokenizer 13 differences (different); repaired tokenizer 15 differences, 0 unresolved (different).
  Dotted headings such as D.B.S were split into the letters d, b, and s. They are one heading token now, and D.B.S stays different from S.B.S.
- Question 35: trial tokenizer 148 differences (different); repaired tokenizer 119 differences, 0 unresolved (different).
  Dotted headings such as D.B.S were split into the letters d, b, and s. They are one heading token now, and D.B.S stays different from S.B.S.
  dy/dx was three tokens and \frac{dy}{dx} was one. Both are now one fraction, while dy/dx and dy/dt stay different.
  A pipeline line File N: …-preprocessed.png was counted as student words. That line is removed before tokenization.
- Question 36: trial tokenizer 183 differences (different); repaired tokenizer 164 differences, 0 unresolved (different).
  Dotted headings such as D.B.S were split into the letters d, b, and s. They are one heading token now, and D.B.S stays different from S.B.S.
  dy/dx was three tokens and \frac{dy}{dx} was one. Both are now one fraction, while dy/dx and dy/dt stay different.
- Question 37: trial tokenizer 14 differences (different); repaired tokenizer 9 differences, 0 unresolved (different).
  dy/dx was three tokens and \frac{dy}{dx} was one. Both are now one fraction, while dy/dx and dy/dt stay different.
- Question 38: trial tokenizer 134 differences (different); repaired tokenizer 142 differences, 0 unresolved (different).
  Dotted headings such as D.B.S were split into the letters d, b, and s. They are one heading token now, and D.B.S stays different from S.B.S.
- Question ?: trial tokenizer 82 differences (different); repaired tokenizer 80 differences, 0 unresolved (different).
  A \frac the old tokenizer could not read became the word frac. That span is now either a fraction or an unresolved parse, not a word.

Remaining confirmed differences and unresolved spans:

- Question 8 (different, paired): 141 differences, 0 unresolved.
  - invented: `` versus `RW`
  - invented: `` versus `i`
  - invented: `` versus `\angle`
  - invented: `` versus `P`
  - invented: `` versus `=`
  - invented: `` versus `90`
  - invented: `` versus `^`
  - invented: `` versus `\circ`
  - invented: `` versus `angle`
  - invented: `` versus `in`
  - invented: `` versus `semicircle`
  - invented: `` versus `join`
  - 129 further differences are in the JSON report.
  Many invented tokens are writing the ground truth left outside a question tag. The comparator does not attach that writing to this question. Those rows are not separate misreadings of ink that the reference tagged here.
- Question 9 (different, paired): 2 differences, 0 unresolved.
  - invented: `` versus `^`
  - invented: `` versus `\circ`
- Question 13 (different, paired): 1 differences, 0 unresolved.
  - wrong: `Q` versus `8`
- Question 14 (different, paired): 2 differences, 0 unresolved.
  - invented: `` versus `^`
  - invented: `` versus `\circ`
- Question 15 (different, paired): 2 differences, 0 unresolved.
  - invented: `` versus `^`
  - invented: `` versus `\circ`
- Question 20 (different, paired): 20 differences, 0 unresolved.
  - wrong: `Ans` versus `Ans`
  - wrong: `20` versus `20`
  - wrong: `B` versus `B`
  - wrong: `Both` versus `Both`
  - wrong: `Assertion` versus `Assertion`
  - wrong: `and` versus `and`
  - wrong: `reason` versus `reason`
  - wrong: `are` versus `are`
  - wrong: `true` versus `true`
  - wrong: `but` versus `but`
  - wrong: `reason` versus `reason`
  - wrong: `R` versus `R`
  - 8 further differences are in the JSON report.
- Question 21 (different, paired): 21 differences, 0 unresolved.
  - wrong: `SECTION` versus `isoscles`
  - missing: `B` versus ``
  - missing: `isosceles` versus ``
  - missing: `As` versus ``
  - missing: `\angle` versus ``
  - missing: `1` versus ``
  - missing: `=` versus ``
  - missing: `\angle` versus ``
  - missing: `2` versus ``
  - missing: `Eq` versus ``
  - missing: `2` versus ``
  - missing: `=` versus ``
  - 9 further differences are in the JSON report.
- Question 22 (different, paired): 27 differences, 0 unresolved.
  - wrong: `\frac{\text{No. of favourable outcomes}}
{\text{No. of all possible outcomes}}` versus `No`
  - wrong: `No` versus `of`
  - wrong: `of` versus `favourable`
  - wrong: `favourable` versus `outcomes`
  - wrong: `outcomes` versus `No`
  - wrong: `=` versus `of`
  - wrong: `100` versus `all`
  - wrong: `-` versus `possible`
  - wrong: `10` versus `outcomes`
  - wrong: `+` versus `No`
  - wrong: `1` versus `of`
  - wrong: `=` versus `favourable`
  - 15 further differences are in the JSON report.
- Question 23 (different, paired): 69 differences, 0 unresolved.
  - missing: `eq` versus ``
  - missing: `3` versus ``
  - missing: `=` versus ``
  - missing: `x` versus ``
  - missing: `-` versus ``
  - missing: `y` versus ``
  - missing: `=` versus ``
  - missing: `1` versus ``
  - missing: `eq` versus ``
  - missing: `4` versus ``
  - missing: `=` versus ``
  - missing: `x` versus ``
  - 57 further differences are in the JSON report.
- Question 25 (different, paired): 1 differences, 0 unresolved.
  - wrong: `than` versus `then`
- Question 26 (different, paired): 43 differences, 0 unresolved.
  - wrong: `\frac{2-(x^{2}-1)^{2}}{2}` versus `2`
  - wrong: `1` versus `-`
  - wrong: `\frac{x^2-1}{2}` versus `x`
  - wrong: `2` versus `-`
  - wrong: `\frac{(x^2 -1)^2}{4}` versus `1`
  - wrong: `\frac{(x^2 -1)^2}{2}` versus `^`
  - wrong: `\frac{2 - (x^2 -1)^2}{2}` versus `2`
  - invented: `` versus `-`
  - invented: `` versus `x`
  - invented: `` versus `x`
  - invented: `` versus `^`
  - invented: `` versus `2`
  - 31 further differences are in the JSON report.
  Many invented tokens are writing the ground truth left outside a question tag. The comparator does not attach that writing to this question. Those rows are not separate misreadings of ink that the reference tagged here.
- Question 27 (different, paired): 55 differences, 0 unresolved.
  - wrong: `Cradii` versus `radii`
  - wrong: `angles` versus `Canales`
  - wrong: `^` versus `given`
  - wrong: `\circ` versus `OPQ`
  - wrong: `^` versus `=`
  - wrong: `\circ` versus `15`
  - wrong: `\Delta` versus `Δ`
  - wrong: `^` versus `+`
  - wrong: `\circ` versus `Also`
  - wrong: `^` versus `+`
  - wrong: `\circ` versus `θ`
  - missing: `+` versus ``
  - 43 further differences are in the JSON report.
- Question 28 (different, paired): 12 differences, 0 unresolved.
  - wrong: `\ne` versus `\neq`
  - wrong: `squaring` versus `①`
  - wrong: `1` versus `eqn`
  - wrong: `eq` versus `①`
  - wrong: `1` versus `25`
  - wrong: `\frac{25a^2}{5}` versus `a`
  - wrong: `1` versus `^`
  - wrong: `and` versus `2`
  - wrong: `2` versus `①`
  - wrong: `prime/This` versus `and`
  - invented: `` versus `②`
  - invented: `` versus `prime/Thus`
- Question 29 (different, paired): 52 differences, 0 unresolved.
  - wrong: `\therefore` versus `-`
  - wrong: `\frac{-b}{a}` versus `\frac{b}{a}`
  - wrong: `\frac{-(-2)}{8}` versus `-`
  - wrong: `\frac{-3}{8}` versus `\frac{-2}{8}`
  - wrong: `\to` versus `-`
  - wrong: `\to` versus `\frac{3}{8}`
  - wrong: `\frac{1-16}{4}` versus `\frac{1}{4}`
  - wrong: `\frac{-15}{4}` versus `-`
  - wrong: `\to` versus `\frac{16}{4}`
  - wrong: `\frac{-3}{8}` versus `-`
  - wrong: `\frac{2}{4}` versus `\frac{15}{4}`
  - wrong: `\frac{-3-4+32}{8}` versus `-`
  - 40 further differences are in the JSON report.
- Question 30 (different, paired): 123 differences, 0 unresolved.
  - wrong: `_` versus `4 a 1/a`
  - wrong: `_` versus `2`
  - wrong: `_` versus `b 1/b`
  - wrong: `_` versus `2`
  - wrong: `_` versus `2 c 1/c`
  - wrong: `_` versus `2`
  - wrong: `_` versus `1 as a 1/a`
  - wrong: `2` versus `2 \ne b 1/b`
  - wrong: `_` versus `2`
  - missing: `2` versus ``
  - missing: `_` versus ``
  - missing: `_` versus ``
  - 111 further differences are in the JSON report.
- Question 31 (different, paired): 22 differences, 0 unresolved.
  - wrong: `the` versus `eachother`
  - wrong: `each` versus `\frac{9+2}{2}`
  - wrong: `other` versus `5`
  - wrong: `\frac{q+2}{2}` versus `=`
  - wrong: `\frac{5}{2}` versus `q`
  - wrong: `=` versus `+`
  - wrong: `\frac{q+2}{2}` versus `2`
  - wrong: `A` versus `A`
  - wrong: `=` versus `=`
  - wrong: `6` versus `6`
  - wrong: `1` versus `1`
  - wrong: `B` versus `B`
  - 10 further differences are in the JSON report.
- Question 32 (different, paired): 17 differences, 0 unresolved.
  - wrong: `-` versus `\checkmark`
  - wrong: `p` versus `\checkmark`
  - wrong: `+` versus `\checkmark`
  - wrong: `q` versus `\checkmark`
  - wrong: `p n/2` versus `\checkmark`
  - wrong: `5` versus `now`
  - wrong: `\boxed` versus `p`
  - wrong: `p` versus `n`
  - wrong: `=` versus `RW`
  - wrong: `20` versus `110`
  - invented: `` versus `120`
  - invented: `` versus `-`
  - 5 further differences are in the JSON report.
- Question 33 (different, paired): 10 differences, 0 unresolved.
  - wrong: `-` versus `=`
  - wrong: `\ge` versus `=`
  - wrong: `\ge` versus `=`
  - wrong: `\ge` versus `=`
  - wrong: `\ge` versus `=`
  - wrong: `\ge` versus `=`
  - wrong: `\ge` versus `=`
  - wrong: `\ge` versus `=`
  - wrong: `\ge` versus `=`
  - wrong: `\ge` versus `=`
- Question 34 (different, paired): 15 differences, 0 unresolved.
  - wrong: `-` versus `=`
  - wrong: `*` versus `x`
  - wrong: `*` versus `x`
  - wrong: `SA` versus `S`
  - wrong: `\times` versus `A`
  - wrong: `22` versus `x`
  - wrong: `\times` versus `2`
  - wrong: `2.1` versus `x`
  - wrong: `\times` versus `2.1`
  - wrong: `\times` versus `x`
  - wrong: `22` versus `x`
  - wrong: `\times` versus `\frac{22}{7}`
  - 3 further differences are in the JSON report.
- Question 35 (different, paired): 119 differences, 0 unresolved.
  - wrong: `side/2` versus `side`
  - wrong: `\frac{22}{7}` versus `22`
  - wrong: `\frac{2156}{3}` versus `2156`
  - wrong: `=` versus `=`
  - wrong: `2744` versus `2027.34`
  - wrong: `-` versus `cm`
  - wrong: `716.66` versus `^`
  - wrong: `\boxed` versus `3`
  - wrong: `=` versus `=`
  - wrong: `2027.34` versus `2025.34`
  - wrong: `cm` versus `cm`
  - wrong: `^` versus `^`
  - 107 further differences are in the JSON report.
- Question 36 (different, paired): 164 differences, 0 unresolved.
  - wrong: `OR` versus `SECTION`
  - wrong: `S` versus `E`
  - wrong: `6` versus `6`
  - wrong: `=` versus `i`
  - wrong: `n/2` versus `AP`
  - wrong: `a` versus `so`
  - wrong: `+` versus `formed`
  - wrong: `l` versus `=`
  - wrong: `we` versus `400`
  - wrong: `know` versus `407.6`
  - wrong: `length` versus `415.2`
  - wrong: `of` versus `a`
  - 152 further differences are in the JSON report.
  Many invented tokens are writing the ground truth left outside a question tag. The comparator does not attach that writing to this question. Those rows are not separate misreadings of ink that the reference tagged here.
- Question 37 (different, paired): 9 differences, 0 unresolved.
  - wrong: `heigh` versus `height`
  - wrong: `DC` versus `BC`
  - wrong: `Debase` versus `De`
  - wrong: `^` versus `base`
  - wrong: `\circ` versus `BC/80`
  - wrong: `\frac{BC}{80\sqrt{3}}` versus `\sqrt`
  - wrong: `^` versus `3`
  - wrong: `\circ` versus `x`
  - missing: `\times` versus ``
- Question 38 (different, paired): 142 differences, 0 unresolved.
  - wrong: `8` versus `As`
  - wrong: `RW` versus `POB`
  - wrong: `i` versus `\Delta`
  - wrong: `\angle` versus `POB`
  - wrong: `P` versus `\Delta`
  - wrong: `=` versus `\theta/360 ^ \circ`
  - wrong: `90` versus `x`
  - wrong: `^` versus `\pi`
  - wrong: `\circ` versus `r`
  - wrong: `angle` versus `^`
  - wrong: `in` versus `2`
  - wrong: `semicircle` versus `-`
  - 130 further differences are in the JSON report.
- Question ? (different, paired): 80 differences, 0 unresolved.
  - wrong: `\to` versus `eqn`
  - wrong: `=` versus `3`
  - wrong: `\frac{1925}{3}` versus `=`
  - wrong: `-` versus `x`
  - wrong: `\frac{1225\sqrt{3}}{4}` versus `-`
  - wrong: `m` versus `y`
  - wrong: `^` versus `=`
  - wrong: `2` versus `1`
  - wrong: `OR` versus `eqn`
  - wrong: `641.66` versus `4`
  - wrong: `-` versus `=`
  - wrong: `\frac{1225\sqrt{3}}{4}` versus `x`
  - 68 further differences are in the JSON report.
  Many invented tokens are writing the ground truth left outside a question tag. The comparator does not attach that writing to this question. Those rows are not separate misreadings of ink that the reference tagged here.

### os-corrector-test / Student4_CorrectorTest

- Question 11: missing_on_ref. Status different.

Remaining confirmed differences and unresolved spans:

- Question 1 (different, paired): 2 differences, 0 unresolved.
  - invented: `` versus `SELECTED`
  - invented: `` versus `B`
- Question 2 (different, paired): 2 differences, 0 unresolved.
  - invented: `` versus `SELECTED`
  - invented: `` versus `C`
- Question 3 (different, paired): 3 differences, 0 unresolved.
  - wrong: `7` versus `7,000`
  - invented: `` versus `SELECTED`
  - invented: `` versus `B`
- Question 5 (different, paired): 2 differences, 0 unresolved.
  - invented: `` versus `SELECTED`
  - invented: `` versus `B`
- Question 6 (different, paired): 5 differences, 0 unresolved.
  - missing: `45` versus ``
  - missing: `82` versus ``
  - missing: `63` versus ``
  - missing: `91` versus ``
  - missing: `37` versus ``
- Question 9 (different, paired): 6 differences, 0 unresolved.
  - wrong: `a` versus `e`
  - wrong: `242,646` versus `read`
  - wrong: `c` versus `b`
  - invented: `` versus `242`
  - invented: `` versus `646`
  - invented: `` versus `c`
- Question 10 (different, paired): 1 differences, 0 unresolved.
  - wrong: `largest` versus `longest`
- Question 11 (different, missing_on_ref): 1 differences, 0 unresolved.
  - invented_question: `` versus `Q=11
(a) because the sec Second child and he dssied he chose
2 number.
(b) 4
(c) A`
- Question ? (different, paired): 20 differences, 0 unresolved.
  - wrong: `Q` versus `8`
  - missing: `=` versus ``
  - missing: `11` versus ``
  - missing: `a` versus ``
  - missing: `because` versus ``
  - missing: `the` versus ``
  - missing: `sec` versus ``
  - missing: `Second` versus ``
  - missing: `child` versus ``
  - missing: `and` versus ``
  - missing: `he` versus ``
  - missing: `disied` versus ``
  - 8 further differences are in the JSON report.

### os-corrector-test / Student10_CorrectorTest

- Question ?: missing_on_pred. Status different.

Remaining confirmed differences and unresolved spans:

- Question 1 (different, paired): 3 differences, 0 unresolved.
  - wrong: `242` versus `-`
  - invented: `` versus `-`
  - invented: `` versus `242`
- Question 2 (different, paired): 2 differences, 0 unresolved.
  - wrong: `22` versus `-`
  - invented: `` versus `22`
- Question 3 (different, paired): 3 differences, 0 unresolved.
  - wrong: `B` versus `3`
  - wrong: `5,000` versus `-`
  - invented: `` versus `6,000`
- Question 4 (different, paired): 2 differences, 0 unresolved.
  - wrong: `B` versus `3`
  - wrong: `neighbouring` versus `neighboring`
- Question 6 (different, paired): 1 differences, 0 unresolved.
  - wrong: `91` versus `9`
- Question 7 (different, paired): 1 differences, 0 unresolved.
  - missing: `a` versus ``
- Question 9 (different, paired): 1 differences, 0 unresolved.
  - wrong: `b` versus `a`
- Question ? (different, missing_on_pred): 1 differences, 0 unresolved.
  - missing_question: `Ans11` versus ``

### os-corrector-test / Student26_CorrectorTest

Uncovered reference text (151 characters), not assigned to a question: \text{Ans 10 a largest number }&= 9753\\ \text{b smallest number }&= 3579\\ \text{c }9753 + 3579 &= 13372 \text{Ans11 b }&0\\ \text{c }&1\\ \text{a }&0


Remaining confirmed differences and unresolved spans:

- Question 1 (different, paired): 1 differences, 0 unresolved.
  - wrong: `356` versus `355`
- Question 2 (different, paired): 1 differences, 0 unresolved.
  - wrong: `22` versus `82`
- Question 3 (different, paired): 1 differences, 0 unresolved.
  - wrong: `4,000` versus `4,000`
- Question 4 (different, paired): 2 differences, 0 unresolved.
  - wrong: `number` versus `numbers`
  - wrong: `s` versus `5`
- Question 5 (different, paired): 1 differences, 0 unresolved.
  - wrong: `20,000` versus `20,000`
- Question 6 (different, paired): 2 differences, 0 unresolved.
  - invented: `` versus `a`
  - invented: `` versus `b`
- Question 8 (different, paired): 1 differences, 0 unresolved.
  - wrong: `6000` versus `5000`
- Question 10 (different, paired): 18 differences, 0 unresolved.
  - invented: `` versus `Ans`
  - invented: `` versus `10`
  - invented: `` versus `a`
  - invented: `` versus `largest`
  - invented: `` versus `number`
  - invented: `` versus `=`
  - invented: `` versus `9753`
  - invented: `` versus `b`
  - invented: `` versus `smallest`
  - invented: `` versus `number`
  - invented: `` versus `=`
  - invented: `` versus `3579`
  - 6 further differences are in the JSON report.
- Question ? (different, paired): 9 differences, 0 unresolved.
  - invented: `` versus `11`
  - invented: `` versus `Ans`
  - invented: `` versus `11`
  - invented: `` versus `b`
  - invented: `` versus `O`
  - invented: `` versus `c`
  - invented: `` versus `1`
  - invented: `` versus `a`
  - invented: `` versus `O`

## sol-5

### amit-sir / DifferentialSolutionWorse

Uncovered reference text (901 characters), not assigned to a question: \frac{x}{2\sqrt{1+y}}\frac{dy}{dx}+\sqrt{1+y}+\frac{y}{2\sqrt{1+x}}+\sqrt{1+x}\frac{dy}{dx}=0 \frac{dy}{dx}[\frac{x}{2\sqrt{1+y}}+\sqrt{1+x}]=-\sqrt{1+y}-\frac{y}{2\sqrt{1+x}} \frac{dy}{dx}[\frac{x+2\sqrt{1+x}\sqrt{1+y}}{2\sqrt{1+y}}]=\frac

- Question 1: trial tokenizer 23 differences (different); repaired tokenizer 33 differences, 0 unresolved (different).
  Dotted headings such as D.B.S were split into the letters d, b, and s. They are one heading token now, and D.B.S stays different from S.B.S.
  dy/dx was three tokens and \frac{dy}{dx} was one. Both are now one fraction, while dy/dx and dy/dt stay different.
  A \frac the old tokenizer could not read became the word frac. That span is now either a fraction or an unresolved parse, not a word.
- Question 3: trial tokenizer 87 differences (different); repaired tokenizer 58 differences, 0 unresolved (different).
  Dotted headings such as D.B.S were split into the letters d, b, and s. They are one heading token now, and D.B.S stays different from S.B.S.
  dy/dx was three tokens and \frac{dy}{dx} was one. Both are now one fraction, while dy/dx and dy/dt stay different.
  A \frac the old tokenizer could not read became the word frac. That span is now either a fraction or an unresolved parse, not a word.
- Question 4: missing_on_ref. Status different.
- Question 5: trial tokenizer 56 differences (different); repaired tokenizer 44 differences, 0 unresolved (different).
  A \frac the old tokenizer could not read became the word frac. That span is now either a fraction or an unresolved parse, not a word.
- Question 7: trial tokenizer 17 differences (different); repaired tokenizer 19 differences, 0 unresolved (different).
  Dotted headings such as D.B.S were split into the letters d, b, and s. They are one heading token now, and D.B.S stays different from S.B.S.
- Question ?: trial tokenizer 6 differences (different); repaired tokenizer 7 differences, 0 unresolved (different).
  dy/dx was three tokens and \frac{dy}{dx} was one. Both are now one fraction, while dy/dx and dy/dt stay different.

Remaining confirmed differences and unresolved spans:

- Question 1 (different, paired): 33 differences, 0 unresolved.
  - wrong: `O` versus `D`
  - wrong: `a 3 \cos ^ 2 t dcos t/dt` versus `a`
  - wrong: `a 3 \sin ^ 2 t d \sin t/dt` versus `\cdot`
  - wrong: `1` versus `3`
  - wrong: `2` versus `\cos`
  - wrong: `dividing` versus `^`
  - wrong: `by` versus `t`
  - wrong: `1` versus `\frac{d\cos t}{dt}`
  - wrong: `6` versus `a`
  - wrong: `pt` versus `3`
  - wrong: `-` versus `\sin`
  - wrong: `\tan` versus `^`
  - 21 further differences are in the JSON report.
- Question 2 (different, paired): 3 differences, 0 unresolved.
  - wrong: `SELECTED` versus `boxed`
  - wrong: `b` versus `circled`
  - invented: `` versus `b`
- Question 3 (different, paired): 58 differences, 0 unresolved.
  - wrong: `write` versus `y`
  - wrong: `\frac{d}{dx}` versus `=`
  - wrong: `x` versus `unclear`
  - wrong: `\frac{d}{dx}` versus `\sqrt`
  - wrong: `y` versus `1`
  - wrong: `0` versus `+`
  - invented: `` versus `y`
  - invented: `` versus `=`
  - invented: `` versus `\frac{-y\sqrt{1+x}}{x}`
  - invented: `` versus `unclear`
  - invented: `` versus `Where`
  - invented: `` versus `\frac{d(x\sqrt{1+y})}{dx}`
  - 46 further differences are in the JSON report.
  Many invented tokens are writing the ground truth left outside a question tag. The comparator does not attach that writing to this question. Those rows are not separate misreadings of ink that the reference tagged here.
- Question 4 (different, missing_on_ref): 1 differences, 0 unresolved.
  - invented_question: `` versus `Q4 Given y=x\log(\frac{x}{a+bx})
To prove x^3\frac{d^2y}{dx^2}=(x\frac{dy}{dx}-y)^2
Sol
y=x\log(\frac{x}{a+bx})
y=x[\log\{x-\log(a-bx)]
\therefore D.B.S w.r.t x
\frac{dy}{dx}=x\cdot\frac{d}{dx}[\log x-\log(a+bx)]
+(\log x-\log(a-bx))\frac{[STRIKE]dx[ENDSTRIKE]}{[STRIKE]dx[ENDSTRIKE]}
\frac{dy}{dx}=[STRIKE]x[ENDSTRIKE]\cdot\frac{1}{[STRIKE]x[ENDSTRIKE]}-\frac{x\cdot[unclear]}{a-bx}\cdot(-b)
+(\log x-\log(a-bx))`
- Question 5 (different, paired): 44 differences, 0 unresolved.
  - wrong: `D` versus `\frac{1}{2}`
  - wrong: `B` versus `\frac{1-[STRIKE][unclear][ENDSTRIKE]}{2}`
  - wrong: `S` versus `-`
  - wrong: `\frac{d}{dt}` versus `\frac{1}{2}`
  - wrong: `a` versus `D.B.S`
  - wrong: `^` versus `\frac{d(a^{\sin^{-1}t})^{1/2}}{dt}`
  - wrong: `\sin` versus `\cdot`
  - wrong: `^` versus `unclear`
  - wrong: `-` versus `\cdot`
  - wrong: `1` versus `\frac{\log a}{2\cdot[STRIKE]a[ENDSTRIKE](a^{\sin^{-1}t})^{3/2}}`
  - wrong: `t` versus `\cdot`
  - wrong: `^` versus `\frac{1}{\sqrt{1-x^2}}`
  - 32 further differences are in the JSON report.
- Question 6 (different, paired): 5 differences, 0 unresolved.
  - wrong: `Z` versus `r`
  - wrong: `n` versus `w`
  - wrong: `with` versus `r`
  - wrong: `x` versus `t`
  - invented: `` versus `x`
- Question 7 (different, paired): 19 differences, 0 unresolved.
  - wrong: `6` versus `7`
  - wrong: `pt` versus `n`
  - wrong: `6` versus `d`
  - wrong: `pt` versus `\cdot`
  - wrong: `6` versus `\frac{dx}{dy}`
  - wrong: `pt` versus `\frac{1}{e^y}`
  - invented: `` versus `lo`
  - invented: `` versus `\frac{de^y}{dy}`
  - invented: `` versus `=`
  - invented: `` versus `\frac{x}{y}`
  - invented: `` versus `+`
  - invented: `` versus `\log`
  - 7 further differences are in the JSON report.
- Question ? (different, paired): 7 differences, 0 unresolved.
  - wrong: `2/6` versus `12 ^ th 22/6`
  - wrong: `12` versus `Test`
  - missing: `th` versus ``
  - missing: `Test` versus ``
  - missing: `Date` versus ``
  - missing: `/` versus ``
  - missing: `/` versus ``

### os-corrector-test / Student10_CorrectorTest

- Question 11: missing_on_ref. Status different.
- Question ?: missing_on_pred. Status different.

Remaining confirmed differences and unresolved spans:

- Question 1 (different, paired): 3 differences, 0 unresolved.
  - wrong: `242` versus `-`
  - invented: `` versus `-`
  - invented: `` versus `242`
- Question 2 (different, paired): 3 differences, 0 unresolved.
  - wrong: `22` versus `-`
  - invented: `` versus `-`
  - invented: `` versus `22`
- Question 3 (different, paired): 2 differences, 0 unresolved.
  - wrong: `5,000` versus `-`
  - invented: `` versus `5,000`
- Question 8 (different, paired): 2 differences, 0 unresolved.
  - invented: `` versus `Ans`
  - invented: `` versus `9`
- Question 9 (different, paired): 3 differences, 0 unresolved.
  - wrong: `find` versus `-`
  - wrong: `palindromes` versus `find`
  - invented: `` versus `plaindromes`
- Question 10 (different, paired): 7 differences, 0 unresolved.
  - wrong: `3579` versus `r`
  - wrong: `-` versus `9579`
  - wrong: `9357` versus `-`
  - wrong: `4122` versus `unclear`
  - invented: `` versus `357`
  - invented: `` versus `\hline`
  - invented: `` versus `4122`
- Question 11 (different, missing_on_ref): 1 differences, 0 unresolved.
  - invented_question: `` versus `Ans 11`
- Question ? (different, missing_on_pred): 1 differences, 0 unresolved.
  - missing_question: `Ans11` versus ``

### os-corrector-test / Student4_CorrectorTest

- Question 3: trial tokenizer 4 differences (different); repaired tokenizer 5 differences, 0 unresolved (different).
- Question 5: trial tokenizer 4 differences (different); repaired tokenizer 5 differences, 0 unresolved (different).
- Question 11: missing_on_ref. Status different.

Remaining confirmed differences and unresolved spans:

- Question 1 (different, paired): 3 differences, 0 unresolved.
  - wrong: `x` versus `×`
  - wrong: `x` versus `×`
  - wrong: `x` versus `×`
- Question 2 (different, paired): 3 differences, 0 unresolved.
  - wrong: `x` versus `×`
  - wrong: `x` versus `×`
  - wrong: `x` versus `×`
- Question 3 (different, paired): 5 differences, 0 unresolved.
  - wrong: `3,000` versus `3`
  - wrong: `x` versus `00`
  - wrong: `x` versus `×`
  - wrong: `x` versus `×`
  - invented: `` versus `×`
- Question 5 (different, paired): 5 differences, 0 unresolved.
  - wrong: `x` versus `×`
  - wrong: `2,000` versus `2`
  - wrong: `x` versus `000`
  - wrong: `x` versus `×`
  - invented: `` versus `×`
- Question 6 (different, paired): 5 differences, 0 unresolved.
  - missing: `45` versus ``
  - missing: `82` versus ``
  - missing: `63` versus ``
  - missing: `91` versus ``
  - missing: `37` versus ``
- Question 9 (different, paired): 7 differences, 0 unresolved.
  - wrong: `are` versus `s`
  - wrong: `242,646` versus `are`
  - wrong: `c` versus `e`
  - invented: `` versus `read`
  - invented: `` versus `242`
  - invented: `` versus `646`
  - invented: `` versus `c`
- Question 10 (different, paired): 1 differences, 0 unresolved.
  - wrong: `it` versus `is`
- Question 11 (different, missing_on_ref): 1 differences, 0 unresolved.
  - invented_question: `` versus `Q=11 (a) because the [STRIKE]sec[ENDSTRIKE] Second Child and he desied he chosed
2 number.
(b) [unclear]
(c) A`
- Question ? (different, paired): 20 differences, 0 unresolved.
  - wrong: `Q` versus `8 21/8/25`
  - missing: `=` versus ``
  - missing: `11` versus ``
  - missing: `a` versus ``
  - missing: `because` versus ``
  - missing: `the` versus ``
  - missing: `sec` versus ``
  - missing: `Second` versus ``
  - missing: `child` versus ``
  - missing: `and` versus ``
  - missing: `he` versus ``
  - missing: `disied` versus ``
  - 8 further differences are in the JSON report.

## Sol against the mini finish line

Each label is a reference token. Unresolved slots are omitted here and listed in the evaluator-repair section. Fixed means Sol matches the ground truth where mini does not. That is a reading difference on these saved transcriptions, not evidence that Sol improved because the tokenizer changed.

- amit-sir / DifferentialSolutionWorse: fixed 99, introduced 34, persistent 1, changed but still wrong 46, unresolved slots 0.
- os-corrector-test / Student10_CorrectorTest: fixed 6, introduced 6, persistent 3, changed but still wrong 0, unresolved slots 0.
- os-corrector-test / Student4_CorrectorTest: fixed 3, introduced 16, persistent 24, changed but still wrong 3, unresolved slots 0.

## Evaluator repair

These rows are tokenizer or reference failures. They are not confirmed recognition errors and they are not inputs to the next OCR prompt or model trial.

None.
