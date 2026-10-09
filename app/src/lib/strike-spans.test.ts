import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import katex from 'katex'
import { prepareMathText } from './amit-math-text.ts'
import { layoutCorrectorMath, type CorrectorLayoutPart } from './corrector-math-layout.ts'
import { validateAndRepairPreparedText } from './amit-math-validation.ts'
import { katexTrustsStrikeMarkup, legalizeOcrMarkers, strikePieces } from './strike-spans.ts'

function joined(text: string): string {
  return strikePieces(text).map((piece) => piece.text).join('')
}

describe('strikePieces', () => {
  it('splits cancelled factors out of the surrounding working', () => {
    const pieces = strikePieces('(dy)/(dx) = [STRIKE]3a[ENDSTRIKE]sin[STRIKE]^2[ENDSTRIKE]t')
    assert.deepEqual(
      pieces.map((piece) => [piece.struck, piece.text]),
      [
        [false, '(dy)/(dx) = '],
        [true, '3a'],
        [false, 'sin'],
        [true, '^2'],
        [false, 't'],
      ],
    )
    assert.equal(joined('(dy)/(dx) = [STRIKE]3a[ENDSTRIKE]sin[STRIKE]^2[ENDSTRIKE]t').includes('STRIKE'), false)
  })

  it('accepts the slash closer and drops a stray end tag', () => {
    const pieces = strikePieces('Ans 1 [STRIKE]123[/STRIKE] 242 [ENDSTRIKE]')
    assert.deepEqual(
      pieces.map((piece) => [piece.struck, piece.text]),
      [
        [false, 'Ans 1 '],
        [true, '123'],
        [false, ' 242 '],
      ],
    )
  })

  it('stops an unclosed strike at the end of the line', () => {
    const pieces = strikePieces('[STRIKE]bad line\nnext line')
    assert.deepEqual(
      pieces.map((piece) => [piece.struck, piece.text]),
      [
        [true, 'bad line'],
        [false, '\nnext line'],
      ],
    )
  })

  it('keeps a closed strike that runs across lines', () => {
    const pieces = strikePieces('[STRIKE]first\nsecond[ENDSTRIKE]\nlive')
    assert.deepEqual(
      pieces.map((piece) => [piece.struck, piece.text]),
      [
        [true, 'first\nsecond'],
        [false, '\nlive'],
      ],
    )
  })

  it('turns a strike inside math into a KaTeX class without breaking the formula', () => {
    const source = String.raw`\(\frac{dy}{[STRIKE]dt[ENDSTRIKE]}\)`
    const pieces = strikePieces(source)
    assert.equal(pieces.length, 1)
    assert.equal(pieces[0].struck, false)
    assert.match(pieces[0].text, /\\htmlClass\{math-strike\}\{dt\}/)
    assert.doesNotMatch(pieces[0].text, /\[STRIKE\]/)

    const prepared = validateAndRepairPreparedText(prepareMathText(pieces[0].text, 'auto'))
    assert.match(prepared, /\\htmlClass\{math-strike\}\{dt\}/)
    const body = prepared.match(/\\\(([\s\S]*?)\\\)/)?.[1] ?? ''
    assert.doesNotThrow(() =>
      katex.renderToString(body, {
        throwOnError: true,
        strict: 'ignore',
        trust: katexTrustsStrikeMarkup,
      }),
    )
  })

  it('drops a line break inside a cancelled math token so the fraction stays whole', () => {
    const source = String.raw`\[\frac{[STRIKE]3a[ENDSTRIKE]\sin^{[STRIKE]2[ENDSTRIKE]}t\,[STRIKE]\\\cos t[ENDSTRIKE]}{[STRIKE]3a[ENDSTRIKE]\cos^{[STRIKE]2[ENDSTRIKE]}t} = \tan t\]`
    const pieces = strikePieces(source)
    assert.equal(pieces.length, 1)
    assert.match(pieces[0].text, /\\htmlClass\{math-strike\}\{\\cos t\}/)
    assert.doesNotMatch(pieces[0].text, /\[STRIKE\]/)
    const body = pieces[0].text.slice(2, -2)
    assert.doesNotThrow(() =>
      katex.renderToString(body, {
        displayMode: true,
        throwOnError: true,
        strict: 'ignore',
        trust: katexTrustsStrikeMarkup,
      }),
    )
  })

  it('turns unclear marks and a trailing dot-accent into text KaTeX can draw', () => {
    assert.equal(legalizeOcrMarkers('see [unclear] here'), 'see ? here')
    assert.equal(legalizeOcrMarkers(String.raw`\(50-14x-2y\.\)`), String.raw`\(50-14x-2y\)`)
  })

  it('keeps a strike inside a multi-line formula in that formula', () => {
    const source = String.raw`\[\begin{array}{ll}
a & b \\
[STRIKE]c[ENDSTRIKE] & d
\end{array}\]`
    const pieces = strikePieces(source)
    assert.equal(pieces.length, 1)
    assert.equal(pieces[0].struck, false)
    assert.match(pieces[0].text, /\\htmlClass\{math-strike\}\{c\}/)
    assert.doesNotMatch(pieces[0].text, /\[STRIKE\]/)
  })
})

const QUESTION_2 = String.raw`\[\begin{aligned}y &= \frac{1}{1+x^{a-b}+x^{c-b}} + \frac{1}{1+x^{b-c}+x^{a-c}}\\&\quad + \frac{1}{1+x^{b-a}+x^{c-a}}\end{aligned}\]
\[y = \frac{1}{1+\frac{x^a}{x^b}+\frac{x^c}{x^b}} + \frac{1}{1+\frac{x^b}{x^c}+\frac{x^a}{x^c}} + \frac{1}{1+\frac{x^b}{x^a}+\frac{x^c}{x^a}}\]
Scanned with CamScanner
\(y = 1\)
`

const QUESTION_25 = String.raw`\([STRIKE]x^2[ENDSTRIKE]+9-6x=[STRIKE][unclear][ENDSTRIKE]x\)
\[\left(\begin{array}{l}(a-b)^2=\\a^2+b^2-2ab\end{array}\right)\]
\(34-6x-10y=50-14x-2y\.\)
OR \(x-y=[STRIKE]16[ENDSTRIKE]2\) ✓
`

function pageText(parts: CorrectorLayoutPart[]): string {
  return parts
    .filter((part) => part.kind !== 'math')
    .map((part) => part.text)
    .join('\n')
}

function assertMathDraws(parts: CorrectorLayoutPart[]) {
  const math = parts.filter((part) => part.kind === 'math')
  assert.ok(math.length > 0)
  for (const part of math) {
    assert.doesNotThrow(
      () =>
        katex.renderToString(part.text, {
          displayMode: part.display,
          throwOnError: true,
          strict: 'ignore',
          trust: katexTrustsStrikeMarkup,
        }),
      part.text,
    )
  }
}

function flatten(parts: CorrectorLayoutPart[]): string {
  return parts
    .map((part) => {
      if (part.kind === 'table') {
        return (part.rows ?? []).map((row) => row.map((cell) => flatten(cell)).join(' | ')).join('\n')
      }
      return part.text
    })
    .join('\n')
}

describe('layoutCorrectorMath — tables', () => {
  it('keeps a strike in the middle of a multi-line array inside that table', () => {
    const source = String.raw`\[\begin{array}{ll}
a & b \\
c & [STRIKE]d[ENDSTRIKE] \\
e & f
\end{array}\]`
    const parts = layoutCorrectorMath(source, 'block')
    const table = parts.find((part) => part.kind === 'table')
    assert.ok(table?.rows)
    assert.equal(table.rows.length, 3)
    const struck = table.rows[1][1].find((part) => part.struck)
    assert.ok(struck)
    assert.match(struck.text, /d/)
    assert.doesNotMatch(flatten(parts), /\[STRIKE\]|&|\\begin|\barray\b/)
  })

  it('draws rows that are missing the array opening', () => {
    const source = String.raw`101x&+&102y&=&304\\\hline
203x&+&203y&=&[STRIKE]90[ENDSTRIKE]609
\end{array}\]`
    const parts = layoutCorrectorMath(source, 'block')
    const table = parts.find((part) => part.kind === 'table')
    assert.ok(table?.rows)
    assert.ok(table.rows.length >= 2)
    const struck = table.rows.flat(2).find((part) => part.struck)
    assert.ok(struck)
    assert.match(struck.text, /90/)
    const visible = flatten(parts)
    assert.doesNotMatch(visible, /&|\\hline|\barray\b/)
  })

  it('drops a partial rule instead of gluing it into the row', () => {
    const source = String.raw`\[\begin{array}{r|r}3&1925\\ &18\\\cline{2-2}&12\\ &?\end{array}\]`
    const parts = layoutCorrectorMath(source, 'block')
    const table = parts.find((part) => part.kind === 'table')
    assert.ok(table?.rows)
    const visible = flatten(parts)
    assert.match(visible, /1925/)
    assert.match(visible, /12/)
    assert.doesNotMatch(visible, /cline|2-2|&/)
  })

  it('leaves a sentence that only contains an ampersand', () => {
    const parts = layoutCorrectorMath('from A & B', 'block')
    assert.equal(parts.some((part) => part.kind === 'table'), false)
    assert.match(flatten(parts), /A & B/)
  })
})

describe('layoutCorrectorMath — stored student work', () => {
  it('draws the aligned block as one formula and leaves the scanner line as text', () => {
    const parts = layoutCorrectorMath(QUESTION_2, 'block')
    const aligned = parts.find((part) => part.kind === 'math' && part.text.includes('\\begin{aligned}'))
    assert.ok(aligned)
    assert.match(aligned.text, /\\&/)
    assertMathDraws(parts)
    const visible = pageText(parts)
    assert.match(visible, /Scanned with CamScanner/)
    assert.doesNotMatch(visible, /htmlClass|\[STRIKE\]|\baligned\b|\\begin/)
  })

  it('draws the array and the struck option without dumping TeX commands', () => {
    const parts = layoutCorrectorMath(QUESTION_25, 'block')
    const table = parts.find((part) => part.kind === 'table')
    assert.ok(table?.rows)
    const cells = flatten(table.rows.flatMap((row) => row.flat()))
    assert.match(cells, /\(a-b\)\^2/)
    assert.match(cells, /a\^2\+b\^2-2ab/)
    const struck = parts.find((part) => part.kind === 'math' && part.text.includes('\\htmlClass{math-strike}{16}'))
    assert.ok(struck)
    assertMathDraws(parts)
    const visible = pageText(parts)
    assert.doesNotMatch(visible, /htmlClass|\[STRIKE\]|\[unclear\]|\\begin|\\\./)
    assert.equal(
      parts.some((part) => part.kind !== 'table' && part.text.includes('\\.')),
      false,
    )
  })
})
