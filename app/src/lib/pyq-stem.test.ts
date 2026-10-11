import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { layoutCorrectorMath, type CorrectorLayoutPart } from './corrector-math-layout.ts'
import { expandTopLevelOr, formatPyqNumber, formatSelectedMarkCounts, groupPyqMarkBands, preparePyqStem, pyqBandHeading, withPaperNumber } from './pyq-stem.ts'

function visible(parts: CorrectorLayoutPart[]): string {
  return parts
    .map((part) => {
      if (part.kind === 'table') {
        return (part.rows ?? []).map((row) => row.map((cell) => visible(cell)).join(' | ')).join('\n')
      }
      return part.text
    })
    .join('\n')
}

function mathText(parts: CorrectorLayoutPart[]): string {
  return parts
    .filter((part) => part.kind === 'math')
    .map((part) => part.text)
    .join('\n')
}

function cellText(row: CorrectorLayoutPart[][]): string {
  return row.map((cell) => visible(cell)).join(' | ')
}

describe('formatSelectedMarkCounts', () => {
  it('lists only the mark kinds that were selected, in band order', () => {
    assert.equal(formatSelectedMarkCounts([5, 1, 1, null]), '2 of 1 mark, 1 of 5 mark');
    assert.equal(formatSelectedMarkCounts([]), '');
  });
});

describe('groupPyqMarkBands', () => {
  it('numbers 1-mark questions first and continues into the next band', () => {
    const bands = groupPyqMarkBands([
      { id: 'long', maxMarks: 5 },
      { id: 'mcq-a', maxMarks: 1 },
      { id: 'short', maxMarks: 2 },
      { id: 'mcq-b', maxMarks: 1 },
      { id: 'case', maxMarks: 4 },
      { id: 'mid', maxMarks: 3 },
    ])
    assert.deepEqual(
      bands.map((band) => [band.marks, band.items.map((item) => `${item.number}:${item.question.id}`)]),
      [
        [1, ['1:mcq-a', '2:mcq-b']],
        [2, ['3:short']],
        [3, ['4:mid']],
        [4, ['5:case']],
        [5, ['6:long']],
      ],
    )
    assert.equal(pyqBandHeading(bands[0].title, [1, 2]), '1 mark questions: MCQs and Assertion-Reason (1–2)')
    assert.equal(pyqBandHeading(bands[1].title, [3]), '2 mark questions: Very short answers (3)')
  })

  it('omits a mark band that has no questions', () => {
    const bands = groupPyqMarkBands([{ id: 'only', maxMarks: 5 }])
    assert.deepEqual(bands.map((band) => band.marks), [5])
    assert.equal(bands[0].items[0].number, 1)
  })
})

describe('formatPyqNumber', () => {
  it('writes case-study parts with a closing parenthesis', () => {
    assert.equal(formatPyqNumber('36'), '36')
    assert.equal(formatPyqNumber('36/i'), '36)i')
    assert.equal(formatPyqNumber('36/iii/a'), '36)iii)a')
    assert.equal(withPaperNumber('36', '1'), '1')
    assert.equal(withPaperNumber('36/i', '1'), '1)i')
    assert.equal(withPaperNumber('36/iii/a', '1'), '1)iii)a')
  })
})

describe('expandTopLevelOr', () => {
  it('lists each alternative of an attempt-either question on its own', () => {
    const expanded = expandTopLevelOr([
      {
        id: 'wrap',
        choiceMode: 'one',
        nodeKind: 'root',
        maxMarks: 5,
        sourceLabel: '2025 Set 1',
        children: [
          { id: 'a', choiceMode: 'all', nodeKind: 'alternative', maxMarks: 5, sourceLabel: null, children: [] },
          { id: 'b', choiceMode: 'all', nodeKind: 'alternative', maxMarks: 5, sourceLabel: null, children: [] },
        ],
      },
    ])
    assert.deepEqual(
      expanded.map((question) => [question.id, question.sourceLabel]),
      [
        ['a', '2025 Set 1'],
        ['b', '2025 Set 1'],
      ],
    )
  })

  it('keeps a passage with an inner OR as one question', () => {
    const caseStudy = {
      id: '36',
      choiceMode: 'all',
      nodeKind: 'root',
      maxMarks: 4,
      sourceLabel: '2026 Set 1',
      children: [
        { id: 'i', choiceMode: 'all', nodeKind: 'part', maxMarks: 1, children: [] },
        {
          id: 'iii',
          choiceMode: 'one',
          nodeKind: 'part',
          maxMarks: 2,
          children: [
            { id: 'iii-a', choiceMode: 'all', nodeKind: 'alternative', maxMarks: 2, children: [] },
            { id: 'iii-b', choiceMode: 'all', nodeKind: 'alternative', maxMarks: 2, children: [] },
          ],
        },
      ],
    }
    const expanded = expandTopLevelOr([caseStudy])
    assert.equal(expanded.length, 1)
    assert.equal(expanded[0].id, '36')
    const bands = groupPyqMarkBands(expanded)
    assert.deepEqual(bands.map((band) => band.marks), [4])
    assert.equal(bands[0].items[0].number, 1)
  })
})

describe('preparePyqStem', () => {
  it('splits assertion and reason onto labeled lines', () => {
    const stem = preparePyqStem(
      '**Assertion (A):** The probability is $\\frac{2}{3}$.<br><br>**Reason (R):** $P(A\\mid B)=\\frac{P(A\\cup B)}{P(B)}$.',
    )
    assert.equal(stem.includes('**'), false)
    assert.equal(stem.includes('<br'), false)
    assert.match(stem, /^Assertion \(A\): The probability is/)
    assert.match(stem, /\n\nReason \(R\): /)
    const parts = layoutCorrectorMath(stem, 'block')
    assert.equal(visible(parts).includes('**'), false)
    assert.equal(visible(parts).includes('<br'), false)
    assert.match(mathText(parts), /\\frac\{2\}\{3\}/)
  })

  it('turns a stored backslash-n between assertion and reason into a break', () => {
    const stem = preparePyqStem(
      '**Assertion (A):** Lines $x=py+q$ are perpendicular when $pp\'+rr\'=1$.\\n\\n**Reason (R):** Two lines $\\vec r=\\vec a_1+\\lambda\\vec b_1$ are perpendicular if $\\vec b_1\\cdot\\vec b_2=0$.',
    )
    assert.match(stem, /Assertion \(A\):/)
    assert.match(stem, /Reason \(R\):/)
    const parts = layoutCorrectorMath(stem, 'block')
    const drawn = mathText(parts)
    assert.match(drawn, /\\vec/)
    assert.match(drawn, /\\lambda/)
    assert.match(drawn, /\\cdot/)
    assert.equal(parts.some((part) => part.kind === 'fallback'), false)
    assert.doesNotMatch(
      parts.filter((part) => part.kind === 'prose').map((part) => part.text).join('\n'),
      /\\vec|\\lambda|\\cdot|<br|\*\*/,
    )
  })
})

describe('layoutCorrectorMath — PYQ formulas', () => {
  it('draws a bmatrix as math instead of a table', () => {
    const parts = layoutCorrectorMath(
      String.raw`If $\begin{bmatrix}3&-1&\sin 3x\\-7&4&\cos 2x\\-11&7&2\end{bmatrix}$ is a singular matrix, then find $x$.`,
      'block',
    )
    assert.equal(parts.some((part) => part.kind === 'table'), false)
    assert.equal(parts.some((part) => part.kind === 'fallback'), false)
    assert.match(mathText(parts), /\\begin\{bmatrix\}/)
  })

  it('repairs a dollar sign that closes inside the matrix environment name', () => {
    const parts = layoutCorrectorMath(
      String.raw`If $\begin{bmatri$x}1 & 0 \\ 0 & 1\end{bmatrix}$ is identity, then find $x$.`,
      'block',
    )
    assert.equal(parts.some((part) => part.kind === 'table'), false)
    assert.match(mathText(parts), /\\begin\{bmatrix\}1/)
  })

  it('draws pmatrix and vmatrix as math', () => {
    const parts = layoutCorrectorMath(
      String.raw`Given $\begin{pmatrix}1 & 2 \\ 3 & 4\end{pmatrix}$ and $\begin{vmatrix}1&0\\0&2\end{vmatrix}$.`,
      'block',
    )
    assert.equal(parts.some((part) => part.kind === 'table'), false)
    assert.match(mathText(parts), /\\begin\{pmatrix\}/)
    assert.match(mathText(parts), /\\begin\{vmatrix\}/)
  })

  it('draws a one-line cases environment as a piecewise function', () => {
    const parts = layoutCorrectorMath(
      String.raw`If $f(x)=\begin{cases}\dfrac{\sin x}{x}+\cos x, & x\ne 0,\\ k, & x=0,\end{cases}$ is continuous at $x=0$, then the value of $k$ is:`,
      'block',
    )
    assert.equal(parts.some((part) => part.kind === 'table'), false)
    assert.match(mathText(parts), /\\begin\{cases\}/)
    assert.match(mathText(parts), /\\end\{cases\}/)
  })

  it('draws a bare cases block as one display formula', () => {
    const parts = layoutCorrectorMath(
      String.raw`If f(x)=\begin{cases}\dfrac{1-\sin^3 x}{3\cos^2 x}, & x<\pi/2\\ a, & x=\pi/2\end{cases} is continuous at $x=\pi/2$.`,
      'block',
    )
    assert.equal(parts.some((part) => part.kind === 'table'), false)
    const display = parts.find((part) => part.kind === 'math' && part.display && part.text.includes('\\begin{cases}'))
    assert.ok(display)
    assert.match(display.text, /f\(x\)=/)
    assert.match(display.text, /\\end\{cases\}/)
  })

  it('keeps a vector formula outside delimiters in math', () => {
    const parts = layoutCorrectorMath(
      preparePyqStem(String.raw`The line \vec{r}=\vec{a}+\lambda\vec{b} meets the plane when \vec{b_1}\cdot\vec{b_2}=0.`),
      'block',
    )
    const drawn = visible(parts)
    assert.match(drawn, /\\vec\{r\}/)
    assert.match(drawn, /\\lambda\\vec\{b\}/)
    assert.match(drawn, /\\cdot/)
    assert.equal(parts.some((part) => part.kind === 'fallback'), false)
  })

  it('draws a probability pipe table with math in the cells', () => {
    const parts = layoutCorrectorMath(
      String.raw`The probabilities are given below:

| $X$ | 0 | 1 | 2 |
|---|---:|---:|---:|
| $P(X)$ | 0.42 | $3k$ | 0.3 |

His income is $Y=800X+50$.`,
      'block',
    )
    const table = parts.find((part) => part.kind === 'table')
    assert.ok(table?.rows)
    assert.equal(table.rows.length, 2)
    assert.equal(table.rows[0].length, 4)
    const header = cellText(table.rows[0])
    assert.match(header, /X/)
    const body = cellText(table.rows[1])
    assert.match(body, /3k/)
    assert.match(body, /0\.42/)
    assert.doesNotMatch(visible(parts), /\|---/)
    const after = parts.filter((part) => part.kind !== 'table')
    assert.match(visible(after), /His income/)
  })
})
