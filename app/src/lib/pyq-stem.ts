export const PYQ_MARK_BANDS = [
  { marks: 1, title: '1 mark questions: MCQs and Assertion-Reason' },
  { marks: 2, title: '2 mark questions: Very short answers' },
  { marks: 3, title: '3 mark questions: Short answers' },
  { marks: 4, title: '4 mark questions: Case-based' },
  { marks: 5, title: '5 mark questions: Long answers' },
] as const

export type PyqMarkBand<T> = {
  marks: number
  title: string
  items: Array<{ question: T; number: number }>
}

/** Chapter list: 1-mark through 5-mark bands, numbered straight through. */
export function groupPyqMarkBands<T extends { maxMarks: number | null }>(
  questions: T[],
): PyqMarkBand<T>[] {
  let number = 1
  const bands: PyqMarkBand<T>[] = []
  const placed = new Set<T>()
  for (const band of PYQ_MARK_BANDS) {
    const items = questions
      .filter((question) => question.maxMarks != null && Math.round(question.maxMarks) === band.marks)
      .map((question) => {
        placed.add(question)
        return { question, number: number++ }
      })
    if (items.length) bands.push({ marks: band.marks, title: band.title, items })
  }
  const rest = questions.filter((question) => !placed.has(question))
  if (rest.length) {
    bands.push({
      marks: 0,
      title: 'Other questions',
      items: rest.map((question) => ({ question, number: number++ })),
    })
  }
  return bands
}

/** A paper question that is only "Attempt either (a) or (b)" becomes those two questions. */
export function expandTopLevelOr<
  T extends {
    choiceMode: string
    nodeKind: string
    sourceLabel?: string | null
    children: T[]
  },
>(questions: T[]): T[] {
  return questions.flatMap((question) => {
    if (question.choiceMode !== 'one') return [question]
    const alternatives = question.children.filter((child) => child.nodeKind === 'alternative')
    if (!alternatives.length) return [question]
    return alternatives.map((child) => ({
      ...child,
      sourceLabel: child.sourceLabel || question.sourceLabel,
    }))
  })
}

/** 36/i and 36/iii/a display as 36)i and 36)iii)a. */
export function formatPyqNumber(questionKey: string): string {
  return questionKey.replaceAll('/', ')')
}

/** On a built paper, 36/iii/a under question 1 displays as 1)iii)a. */
export function withPaperNumber(questionKey: string, paperNumber: string): string {
  const parts = questionKey.split('/')
  parts[0] = paperNumber
  return parts.join(')')
}

/** Counts such as "2 of 1 mark, 1 of 5 mark". Kinds with nothing selected are left out. */
export function formatSelectedMarkCounts(marks: Array<number | null | undefined>): string {
  const counts = new Map<number, number>();
  for (const mark of marks) {
    if (mark == null || !Number.isFinite(mark)) continue;
    const band = Math.round(mark);
    counts.set(band, (counts.get(band) ?? 0) + 1);
  }
  const known = new Set<number>(PYQ_MARK_BANDS.map((band) => band.marks));
  const parts = PYQ_MARK_BANDS.flatMap((band) => {
    const count = counts.get(band.marks) ?? 0;
    return count ? [`${count} of ${band.marks} mark`] : [];
  });
  const other = [...counts.entries()].reduce(
    (sum, [band, count]) => (known.has(band) ? sum : sum + count),
    0,
  );
  if (other) parts.push(`${other} other`);
  return parts.join(', ');
}

export function pyqBandHeading(title: string, numbers: number[]): string {
  if (!numbers.length) return title
  const first = numbers[0]
  const last = numbers[numbers.length - 1]
  return `${title} (${first === last ? first : `${first}–${last}`})`
}

/**
 * Assertion-reason stems are stored as Markdown bold and HTML breaks.
 * Turn those into two labeled lines before the math renderer sees them.
 */
export function preparePyqStem(text: string): string {
  if (!text) return ''
  let stem = text.replace(/\r\n?/g, '\n')
  stem = stem.replace(/<br\s*\/?>/gi, '\n')
  stem = stem.replace(/\\n(?![a-zA-Z])/g, '\n')
  stem = stem.replace(/\*\*/g, '')
  return splitAssertionReason(stem)
}

function splitAssertionReason(text: string): string {
  const match = text.match(/Assertion\s*\(A\)\s*:?\s*([\s\S]*?)\s*Reason\s*\(R\)\s*:?\s*([\s\S]*)/i)
  if (!match || match.index == null) return text
  const before = text.slice(0, match.index).trim()
  const assertion = collapseBlankLines(match[1])
  const reason = collapseBlankLines(match[2])
  return [before, `Assertion (A): ${assertion}`, `Reason (R): ${reason}`].filter(Boolean).join('\n\n')
}

function collapseBlankLines(value: string): string {
  return value.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
}
