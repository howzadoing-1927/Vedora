import katex from 'katex'
import { prepareMathText } from './amit-math-text.ts'
import { validateAndRepairPreparedText } from './amit-math-validation.ts'
import { locatePipeTable, parseLatexTableBlock } from './display-tables.ts'
import { wrapBareDisplayEnvironments } from './format-math-text.ts'
import {
  katexTrustsStrikeMarkup,
  legalizeOcrMarkers,
  readableMathFallback,
  strikePieces,
  type StrikePiece,
} from './strike-spans.ts'
import { takeDelimited, tokenizeMathSegments } from './tokenize-math-segments.ts'

export type CorrectorMathMode = 'inline' | 'block' | 'auto' | 'raw'

export type CorrectorLayoutPart = {
  kind: 'prose' | 'math' | 'fallback' | 'table'
  text: string
  display: boolean
  struck: boolean
  headerRow?: boolean
  rows?: CorrectorLayoutPart[][][]
}

/**
 * Student work, one math span at a time.
 * A span KaTeX already accepts is not passed through prepareMathText.
 * A span that fails becomes readable text for that span only.
 */
export function layoutCorrectorMath(text: string, mode: CorrectorMathMode = 'auto'): CorrectorLayoutPart[] {
  if (!text) return []
  const legal = shieldDisplayMath(legalizeOcrMarkers(text))
  const parts: CorrectorLayoutPart[] = []
  for (const segment of splitTableSegments(legal)) {
    if (segment.kind === 'table') {
      parts.push({
        kind: 'table',
        text: '',
        display: false,
        struck: false,
        headerRow: segment.headerRow,
        rows: segment.rows.map((row) => row.map((cell) => layoutFormulas(cell, mode))),
      })
    } else {
      parts.push(...layoutFormulas(segment.text, mode))
    }
  }
  return parts.filter((part) => part.kind === 'table' || part.text.length > 0)
}

function layoutFormulas(text: string, mode: CorrectorMathMode): CorrectorLayoutPart[] {
  const pieces = strikePieces(text)
  const parts: CorrectorLayoutPart[] = []
  for (const piece of pieces) {
    parts.push(...layoutPiece(piece, mode))
  }
  return parts.filter((part) => part.text.length > 0)
}

function layoutPiece(piece: StrikePiece, mode: CorrectorMathMode): CorrectorLayoutPart[] {
  const parts: CorrectorLayoutPart[] = []
  for (const token of tokenizeMathSegments(piece.text)) {
    const math = classifyDelimited(token)
    if (math) {
      if (mathRenders(math.tex, math.display)) {
        parts.push({ kind: 'math', text: math.tex, display: math.display, struck: piece.struck })
      } else {
        parts.push(...fallbackParts(math.tex, piece.struck))
      }
      continue
    }
    const prepared = validateAndRepairPreparedText(prepareMathText(token, mode))
    if (prepared) parts.push({ kind: 'prose', text: prepared, display: false, struck: piece.struck })
  }
  return parts
}

function classifyDelimited(token: string): { tex: string; display: boolean } | null {
  if (token.startsWith('$$') && token.endsWith('$$') && token.length >= 4) {
    return { tex: token.slice(2, -2), display: true }
  }
  if (token.startsWith('\\[') && token.endsWith('\\]') && token.length >= 4) {
    return { tex: token.slice(2, -2), display: true }
  }
  if (token.startsWith('\\(') && token.endsWith('\\)') && token.length >= 4) {
    return { tex: token.slice(2, -2), display: false }
  }
  if (token.startsWith('$') && token.endsWith('$') && !token.startsWith('$$') && token.length >= 2) {
    return { tex: token.slice(1, -1), display: false }
  }
  return null
}

function mathRenders(tex: string, display: boolean): boolean {
  try {
    katex.renderToString(tex, {
      displayMode: display,
      throwOnError: true,
      strict: 'ignore',
      trust: katexTrustsStrikeMarkup,
    })
    return true
  } catch {
    return false
  }
}

function fallbackParts(tex: string, pieceStruck: boolean): CorrectorLayoutPart[] {
  const parts: CorrectorLayoutPart[] = []
  const pattern = /\\htmlClass\{math-strike\}\{([^{}]*)\}/g
  let last = 0
  for (const match of tex.matchAll(pattern)) {
    const index = match.index ?? 0
    pushFallback(parts, tex.slice(last, index), false)
    pushFallback(parts, match[1] ?? '', true)
    last = index + match[0].length
  }
  pushFallback(parts, tex.slice(last), pieceStruck)
  return parts
}

function pushFallback(parts: CorrectorLayoutPart[], raw: string, struck: boolean) {
  const text = readableMathFallback(raw)
  if (!text) return
  parts.push({ kind: 'fallback', text, display: false, struck })
}

type TableSegment = { kind: 'table'; rows: string[][]; headerRow: boolean; start: number; end: number }
type TextSegment = { kind: 'text'; text: string }

function splitTableSegments(text: string): Array<TextSegment | { kind: 'table'; rows: string[][]; headerRow: boolean }> {
  const segments: Array<TextSegment | { kind: 'table'; rows: string[][]; headerRow: boolean }> = []
  let cursor = 0
  while (cursor < text.length) {
    const next = findNextTable(text, cursor)
    if (!next) {
      segments.push({ kind: 'text', text: text.slice(cursor) })
      break
    }
    if (next.start > cursor) segments.push({ kind: 'text', text: text.slice(cursor, next.start) })
    segments.push({ kind: 'table', rows: next.rows, headerRow: next.headerRow })
    cursor = Math.max(next.end, cursor + 1)
  }
  return segments
}

const MATH_ENV_RE = /\\begin\{(?:bmatrix|pmatrix|vmatrix|Vmatrix|matrix|cases)\}/

/**
 * Keep matrices and piecewise functions as one formula.
 * A `$` that lands inside `\begin{bmatrix}` would close the span before KaTeX
 * sees the environment, so that dollar is removed before spans are measured.
 */
function shieldDisplayMath(text: string): string {
  const repaired = text.replace(/\\begin\{([A-Za-z]*)\$([A-Za-z]*)\}/g, '\\begin{$1$2}')
  const wrapped = wrapBareDisplayEnvironments(repaired)
  return wrapped.replace(
    /([A-Za-z](?:_\{[^{}]+\}|_[A-Za-z0-9]+)?(?:\([^()\n]*\))?\s*=\s*)\\\[/g,
    '\\[$1',
  )
}

function findNextTable(text: string, from: number): TableSegment | null {
  const env = findNextEnvTable(text, from)
  const orphan = findNextOrphan(text, from)
  const pipe = findNextPipe(text, from)
  if (env && orphan && orphan.start < env.start && env.start < orphan.end) {
    return earlierTable(env, pipe)
  }
  const latex = env && (!orphan || env.start <= orphan.start) ? env : orphan
  return earlierTable(latex, pipe)
}

function earlierTable(left: TableSegment | null, right: TableSegment | null): TableSegment | null {
  if (!left) return right
  if (!right) return left
  return left.start <= right.start ? left : right
}

function findNextPipe(text: string, from: number): TableSegment | null {
  const hidden = nonTableMathSpans(text)
  let cursor = from
  while (cursor < text.length) {
    const found = locatePipeTable(text, cursor)
    if (!found) return null
    const insideMath = hidden.some((span) => span.start <= found.start && found.start < span.end)
    if (!insideMath) {
      return { kind: 'table', rows: found.rows, headerRow: found.headerRow, start: found.start, end: found.end }
    }
    cursor = Math.max(found.end, cursor + 1)
  }
  return null
}

function findNextEnvTable(text: string, from: number): TableSegment | null {
  const beginRe = /\\begin\{(tabular\*?|array)\}/g
  beginRe.lastIndex = from
  let match: RegExpExecArray | null
  while ((match = beginRe.exec(text))) {
    const envName = match[1]
    const endRe = new RegExp(`\\\\end\\{${envName.replace('*', '\\*')}\\}`)
    const endMatch = endRe.exec(text.slice(match.index))
    if (!endMatch || endMatch.index == null) continue
    let start = match.index
    let end = match.index + endMatch.index + endMatch[0].length
    const before = text.slice(from, start)
    const open = before.match(/(\\\[|\$\$)\s*$/)
    if (open) start -= open[0].length
    const close = text.slice(end).match(/^\s*(\\\]|\$\$)/)
    if (close) end += close[0].length
    const parsed = parseLatexTableBlock(text.slice(start, end))
    if (!parsed) continue
    return { kind: 'table', rows: parsed.rows, headerRow: parsed.headerRow, start, end }
  }
  return null
}

function findNextOrphan(text: string, from: number): TableSegment | null {
  const lines = lineOffsets(text)
  const hidden = nonTableMathSpans(text)
  for (let i = 0; i < lines.length; i += 1) {
    if (lines[i].start < from) continue
    if (hidden.some((span) => span.start <= lines[i].start && lines[i].start < span.end)) continue
    if (MATH_ENV_RE.test(lines[i].line)) continue
    if (!isTableRow(lines[i].line)) continue
    const amp = lines[i].line.indexOf('&')
    if (
      amp >= 0 &&
      hidden.some((span) => span.start <= lines[i].start + amp && lines[i].start + amp < span.end)
    ) {
      continue
    }
    let j = i + 1
    while (j < lines.length) {
      if (hidden.some((span) => span.start <= lines[j].start && lines[j].start < span.end)) break
      const line = lines[j].line
      if (isCloser(line) || isTableRow(line) || (hasColumn(line) && lineEndsRow(lines[j - 1].line))) {
        j += 1
        continue
      }
      break
    }
    const start = lines[i].start
    const end = lines[j - 1].end
    if (MATH_ENV_RE.test(text.slice(start, end))) continue
    const parsed = parseLatexTableBlock(text.slice(start, end))
    if (!parsed) continue
    return { kind: 'table', rows: parsed.rows, headerRow: parsed.headerRow, start, end }
  }
  return null
}

function nonTableMathSpans(text: string): Array<{ start: number; end: number }> {
  const spans: Array<{ start: number; end: number }> = []
  let i = 0
  while (i < text.length) {
    const open = mathOpenAt(text, i)
    if (!open) {
      i += 1
      continue
    }
    const span = open.kind === 'dollar'
      ? takeDollar(text, i, open.display)
      : takeDelimited(text, i, open.open, open.close)
    if (!span) {
      i += 1
      continue
    }
    if (!/\\begin\{(?:tabular\*?|array)\}/.test(span.text)) {
      spans.push({ start: i, end: span.end })
    }
    i = span.end
  }
  return spans
}

function mathOpenAt(text: string, index: number): { kind: 'delim'; open: string; close: string } | { kind: 'dollar'; display: boolean } | null {
  if (text.startsWith('\\[', index)) return { kind: 'delim', open: '\\[', close: '\\]' }
  if (text.startsWith('\\(', index)) return { kind: 'delim', open: '\\(', close: '\\)' }
  if (text.startsWith('$$', index)) return { kind: 'dollar', display: true }
  if (text[index] === '$' && text[index + 1] !== '$') return { kind: 'dollar', display: false }
  return null
}

function takeDollar(text: string, index: number, display: boolean): { text: string; end: number } | null {
  const closeAt = text.indexOf(display ? '$$' : '$', index + (display ? 2 : 1))
  if (closeAt < 0) return null
  const end = closeAt + (display ? 2 : 1)
  return { text: text.slice(index, end), end }
}

function lineOffsets(text: string): Array<{ start: number; end: number; line: string }> {
  const lines: Array<{ start: number; end: number; line: string }> = []
  let start = 0
  for (const line of text.split('\n')) {
    lines.push({ start, end: start + line.length, line })
    start += line.length + 1
  }
  return lines
}

function hasColumn(line: string): boolean {
  return line.includes('&')
}

function lineEndsRow(line: string): boolean {
  return /\\\\|\\hline|\\cline\{|\\end\{(?:array|tabular\*?)\}\b/.test(line)
}

function isCloser(line: string): boolean {
  return /\\end\{(?:array|tabular\*?)\}\s*(?:\\\]|\$\$)?\s*$/.test(line.trim())
}

function isTableRow(line: string): boolean {
  return hasColumn(line) && lineEndsRow(line)
}
