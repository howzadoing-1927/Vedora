const LEAK_MARKERS = [
  '","finalAnswer"',
  '"finalAnswer"',
  '"keyIdea"',
  '"concepts"',
  '```json',
  '```JSON',
  'to=assistant',
  'to=final',
  'end-of-message',
  '{"solution"',
];

/** Drop a solver schema tail that was written inside the solution prose. */
export function stripSolutionLeak(text: string): string {
  if (!text) return '';
  let cut = text.length;
  for (const marker of LEAK_MARKERS) {
    const index = text.indexOf(marker);
    if (index !== -1 && index < cut) cut = index;
  }
  return text.slice(0, cut).replace(/[",\s]+$/u, '').trim();
}
