import { plainReportText } from '../reports/reportText.ts'
import { tokenizeMathSegments } from './tokenize-math-segments.ts'

export type StrikePiece = {
  struck: boolean
  text: string
}

type Interval = { start: number; end: number }

const STRIKE_TAG = /\[STRIKE\]|\[ENDSTRIKE\]/gi

/** KaTeX refuses \htmlClass unless this command is trusted. */
export function katexTrustsStrikeMarkup(context: { command: string }): boolean {
  return context.command === '\\htmlClass'
}

/**
 * OCR markers that are not TeX.
 * [unclear] becomes a question mark so it cannot sit inside a math group.
 * A trailing \. is a misread checkmark, not the dot accent.
 */
export function legalizeOcrMarkers(text: string): string {
  return text.replace(/\[unclear\]/gi, '?').replace(/\\\.(?=\s*(?:\\\)|\\\]|$))/gm, '')
}

/**
 * Split student work into live ink and struck ink.
 * [STRIKE]...[ENDSTRIKE] (and the [/STRIKE] alias) never appear in the result.
 * An unclosed [STRIKE] runs to the end of its line. A strike inside math
 * delimiters becomes \htmlClass{math-strike}{...} so the formula stays intact.
 */
export function strikePieces(text: string): StrikePiece[] {
  if (!text) return []
  const normalized = legalizeOcrMarkers(text).replace(/\[\/STRIKE\]/gi, '[ENDSTRIKE]')
  const promoted = promoteStrikesInsideMath(normalized)
  return piecesFromTags(promoted)
}

/** Page text for a span KaTeX refused. Strike commands become their inner ink. */
export function readableMathFallback(tex: string): string {
  const withoutStrike = tex.replace(/\\htmlClass\{math-strike\}\{([^{}]*)\}/g, '$1')
  const withoutEnv = withoutStrike
    .replace(/\\begin\{[a-zA-Z*]+\}(?:\[[^\]]*\]|\{[^}]*\})*/g, '')
    .replace(/\\end\{[a-zA-Z*]+\}/g, '')
  return plainReportText(withoutEnv)
}

function promoteStrikesInsideMath(text: string): string {
  return tokenizeMathSegments(text)
    .map((token) => {
      if (!isDelimitedMathToken(token)) return token
      return token.replace(/\[STRIKE\]([\s\S]*?)\[ENDSTRIKE\]/gi, (full, inner: string) => {
        if (!canWrapStrikeInMath(inner)) return full
        // A line-break inside the span is not part of the cancelled token.
        const ink = inner.replace(/\\\\/g, ' ').replace(/[ \t\n]+/g, ' ').trim()
        if (!ink) return full
        return `\\htmlClass{math-strike}{${ink}}`
      })
    })
    .join('')
}

function isDelimitedMathToken(token: string): boolean {
  return (
    (token.startsWith('$$') && token.endsWith('$$') && token.length >= 4) ||
    (token.startsWith('$') && token.endsWith('$') && token.length >= 2 && !token.startsWith('$$')) ||
    (token.startsWith('\\[') && token.endsWith('\\]') && token.length >= 4) ||
    (token.startsWith('\\(') && token.endsWith('\\)') && token.length >= 4)
  )
}

function canWrapStrikeInMath(inner: string): boolean {
  if (!inner.trim()) return false
  if (/\[(?:\/|END)?STRIKE\]/i.test(inner)) return false
  if (/\\htmlClass/i.test(inner)) return false
  let depth = 0
  for (const char of inner) {
    if (char === '{') depth += 1
    else if (char === '}') {
      depth -= 1
      if (depth < 0) return false
    }
  }
  return depth === 0
}

function piecesFromTags(text: string): StrikePiece[] {
  type Tag = { kind: 'open' | 'close'; index: number; length: number }
  const tags: Tag[] = []
  for (const match of text.matchAll(STRIKE_TAG)) {
    tags.push({
      kind: match[0].toUpperCase() === '[STRIKE]' ? 'open' : 'close',
      index: match.index ?? 0,
      length: match[0].length,
    })
  }
  if (tags.length === 0) return [{ struck: false, text }]

  const openStack: Tag[] = []
  const struck: Interval[] = []
  const hidden: Interval[] = []

  for (const tag of tags) {
    if (tag.kind === 'open') {
      openStack.push(tag)
      continue
    }
    hidden.push({ start: tag.index, end: tag.index + tag.length })
    const open = openStack.pop()
    if (!open) continue
    hidden.push({ start: open.index, end: open.index + open.length })
    struck.push({ start: open.index + open.length, end: tag.index })
  }

  for (const open of openStack) {
    hidden.push({ start: open.index, end: open.index + open.length })
    const lineEnd = text.indexOf('\n', open.index)
    struck.push({
      start: open.index + open.length,
      end: lineEnd === -1 ? text.length : lineEnd,
    })
  }

  const cuts = new Set<number>([0, text.length])
  for (const span of [...struck, ...hidden]) {
    cuts.add(span.start)
    cuts.add(span.end)
  }
  const points = [...cuts].sort((a, b) => a - b)
  const pieces: StrikePiece[] = []
  for (let i = 0; i < points.length - 1; i += 1) {
    const start = points[i]
    const end = points[i + 1]
    if (start >= end) continue
    if (hidden.some((span) => start >= span.start && end <= span.end)) continue
    const isStruck = struck.some((span) => start >= span.start && end <= span.end)
    const chunk = text.slice(start, end)
    const previous = pieces.at(-1)
    if (previous && previous.struck === isStruck) previous.text += chunk
    else pieces.push({ struck: isStruck, text: chunk })
  }
  return pieces.filter((piece) => piece.text.length > 0)
}
