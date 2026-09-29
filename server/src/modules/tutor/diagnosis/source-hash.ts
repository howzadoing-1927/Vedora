import { createHash } from 'crypto';

/** Key-stable JSON so object key order does not change the hash. */
export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map((item) => stableStringify(item)).join(',')}]`;
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`).join(',')}}`;
}

export function sourceHashOf(input: {
  marking: unknown;
  awardedMarks: number | null;
  maxMarks: number;
  markingSchemaVersion: string | null;
}): string {
  return createHash('sha256').update(stableStringify(input)).digest('hex');
}
