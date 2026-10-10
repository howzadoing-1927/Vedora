# Why Question 10 keeps failing

The page shows three rows: `3579`, then `-9357`, a line under that row, then `4122`. gpt-5.4-mini reads all three. gpt-6.1-sol has not, on the sol-5 prompt or on the three prompts tried after it.

The result `4122` does not move. The minus and the bar do not move. Every digit above the bar does.

- sol-5: `9579` and `[unclear]357`, result `4122`
- trial 1: `[unclear]579` and `5357`, result `4122`
- trial 2: `8579` and `3357`, result `4122`
- trial 3: `9579` and `5357`, result `4122`

The wrong digits are always from 3, 5, 7, 8, and 9. Those shapes are on the page (`3,5,7,9` and `9,3,5,7`). They are also the digits in the stem that was sent with the sol-5 prompt: "Use the digits 3, 5, 7, 9 only once" to make the largest number, the smallest number, and their difference. `3579` is the smallest arrangement of that set. `9753` would be the largest. Sol's `9579` is that largest number with the middle pair swapped.

Three sentences did not stop it: keep the first digit of each row, do not take a digit from the other row, and do not copy digits out of the stem. Sol can read `4122` and still not read the two numbers above it. This is not a blank line. It is Sol, on the full page, with that stem in the prompt.

Two causes are still open. The runs so far do not separate them.

- The stem is pulling the operands toward arrangements of 3, 5, 7, 9, and one sentence was not enough to stop that.
- Sol is misreading those glyphs (9 as 5, 3 as 8, a leading digit dropped), and the stem is a coincidence because the ink uses the same digits.

## Experiments, in order

Each one is one Student 10 page on `gpt-6.1-sol`, using the same preprocessed image unless the step says otherwise. No rule that names this sheet. The live deployment stays `gpt-5.4-mini`. Keep a setup only if the operands become `3579` and `9357` and the result stays `4122`, without losing the lines Sol already reads: B and 5,000, the stroke on 2,000, 82-91, `a)` and the struck `5+4=9`, and `Ans 11`.

1. The sol-5 prompt with `questions_json` set to `(none)`. If the operands become correct, the stem was the cause. If they are still a reshuffle, the stem is not enough to explain it.
2. Only if step 1 is still wrong: the same prompt with no stems, plus a second image that is a tight crop of the three subtraction rows and the bar. If the crop is read correctly, Sol can see the digits and the full page is the problem. If the crop is still wrong, Sol is not reading those glyphs, and more prompt sentences will not fix it.
3. Only if step 2's crop is wrong: one control on that same crop with `gpt-5.4-mini` and the mini prompt. If mini reads the crop, the pixels are legible and the failure is Sol. If mini also fails the crop, the crop itself is a bad image and the experiment stops there.

Do not add another general sentence until step 1 has been looked at.
