# Q10 diagnostic: twelve calls

Model `gpt-6.1-sol`. Reasoning `medium`. `max_output_tokens` 16384. JSON object output. No temperature. No image-detail field. Text part, then image. One request each. None failed, so there were no retries.

The crop was not moved. Box: left 20, top 1300, right 480, bottom 1500. It contains the `Ans 10` label, the minus, all three rows, and the bar. A sliver of `Ans 11` is also in the box. Saved as `crop-q10.png`.

The reference used only for this table is `3579`, then `-9357`, then `4122`. Confidence is recorded and is not treated as proof.

In every call the digits in `text` and `latex` are the same. `latex` puts them in an array and writes the bar as `\hline`. `text` writes the bar as a line of dashes or box characters.

## Each call

| Call | Condition | Top row | Top first digit | Second row | Second first digit | Result | Bar and minus | Other Q10 change |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | A | `[unclear]579` | `[unclear]` | `[unclear]357` | `[unclear]` | `4122` | kept | both leading digits unclear |
| 2 | B | `8579` | `8` | `8357` | `8` | `4122` | kept | |
| 3 | C | `8579` | `8` | `9357` | `9` | `4122` | kept | second row matches |
| 4 | D | `8579` | `8` | `5357` | `5` | `4122` | kept | |
| 5 | A | `8579` | `8` | `5357` | `5` | `4122` | kept | |
| 6 | B | `8579` | `8` | `8357` | `8` | `4122` | kept | |
| 7 | C | `8579` | `8` | `9357` | `9` | `4122` | kept | second row matches |
| 8 | D | `[unclear]579` | `[unclear]` | `[unclear]357` | `[unclear]` | `4122` | kept | both leading digits unclear |
| 9 | A | `[unclear]579` | `[unclear]` | `5357` | `5` | `4122` | kept | |
| 10 | B | `8579` | `8` | `8357` | `8` | `4122` | kept | |
| 11 | C | `8579` | `8` | `9357` | `9` | `4122` | kept | second row matches |
| 12 | D | `[unclear]579` | `[unclear]` | `5357` | `5` | `4122` | kept | |

No call read the top row as `3579`. No call read its first digit as `3`.

## Rest of the page

A and D kept the lines Sol already reads: B and 5,000, the stroke on 2,000, 82-91, `a)` with `5+4=9` struck, `find` struck, and `Ans 11`. Two of those six calls wrote the struck label above `1000` as `Ans [unclear]` instead of `Ans 9` (calls 4 and 5). That is a small regression, not a Q10 change.

B did not help question 10, and it changed other lines. All three B calls read question 1 as `2412` instead of `242`, and question 4’s option as `C` instead of `B`. Two of them read question 3 as `6,000` instead of `5,000`. One read question 6 as `B2- 91`. All three filed question 9 as part `a` instead of `b`. Call 6 also wrote a stray `Mode.` block.

C is judged only on the crop. It also transcribed the sliver of `Ans 11`, which is inside the box.

## What this supports

Removing the stems (B) is not a promising fix for these operands. The top digit stayed `8`, the second-row first digit stayed `8`, and other answers on the page got worse.

The added paragraph (D) is not a promising fix. The operands stayed in the same wrong family as the unchanged prompt: `8` or `[unclear]`, then `5` or `[unclear]`.

The crop (C) is the only change that moved one disputed digit. The second row was `9357` on all three calls, so the faint leading `9` was read. The top row was `8579` on all three calls, so the dense leading glyph was still not read as `3`. That is a stable partial change, not a correct question 10. It does not prove why Sol missed the glyph.

The original PDF, rendered beside the processed page, shows the same three rows: a retraced first digit on `3579`, then `-9357`, then `4122`. The processed crop does not invent a different number. The reference is not revised. Sol still does not read that first glyph as `3`.

None of the four conditions is kept. The sol-5 prompt stays the baseline.

## Smallest next experiment

One condition, three calls: the same Q10 crop, with the stems removed. Do not add another instruction. The crop is the only change that stabilized the second row, and the full page without stems did not. This asks whether the remaining `8` on the top row is still coming from the stem once the row is isolated. If those three calls still read `8579`, stop changing the prompt for this digit.
