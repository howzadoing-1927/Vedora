# Student 10 Sol trials on gpt-6.1-sol

Three runs. Each one started from the sol-5 prompt and added a general rule. None of them is kept. The saved sol-5 prompt is unchanged, and the live OCR deployment is still gpt-5.4-mini.

The decision used the page, not a token count. A trial was kept only if `find` stayed struck, which matches the page, and the subtraction read `3579`, `-9357`, `4122`, while question 3 stayed B and 5,000, question 5 kept the stroke on 2,000, question 6 stayed 82-91, question 7 kept `a)` and the strike on `5+4=9`, and `Ans 11` stayed.

## What was already wrong

`find` is struck on the page. Sol-5 and all three trials strike it. The ground truth had left it live; that reference now has `[STRIKE]find[ENDSTRIKE]`. The strike is not a Sol miss.

On question 10 the page has `3579`, then `-9357`, a line, then `4122`. Sol-5 wrote `9579` and an unclear `357`. That miss is unchanged. The diagnosis and the next experiments are in `question-10.md`.

## Trial 1 — discarded

Added: a strike ends where the stroke ends, and a vertical subtraction keeps the first digit of each row.

Question 9 keeps `[STRIKE]find[ENDSTRIKE]`, which matches the page. Question 10 is `[unclear]579` minus `5357`, then `4122`. The previously correct lines stayed correct.

## Trial 2 — discarded

Replaced those sentences. Cancel a word only when the stroke crosses that word, not because it is redundant. In a vertical sum, do not write `[unclear]` for a digit-shaped glyph, and do not take a digit from another row.

Question 9 is unchanged. Question 10 is `8579` minus `3357`, then `4122`. The previously correct lines stayed correct.

## Trial 3 — discarded

The first two digit rules did not stop the rows being rewritten as other arrangements of 3, 5, 7, and 9, which are the digits named in the question stem. This trial says the stems are not ink, and it asks for a last look that removes a strike when no stroke crosses the word.

This trial was aimed at a strike that is actually on the page, so removing it would have been wrong. The strike stayed, which is correct. Question 10 is `9579` minus `5357`, then `4122`. The previously correct lines stayed correct.

## Result

The two question 10 operands are still wrong after three tries. Every reading is a different wrong pair (`9579` / unclear `357`, `[unclear]579` / `5357`, `8579` / `3357`, `9579` / `5357`). None is `3579` and `9357`. `find` stays struck, which is what the page shows.

Nothing from these trials replaces the sol-5 prompt.
