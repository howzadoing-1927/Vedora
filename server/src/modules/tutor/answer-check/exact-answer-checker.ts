import { Injectable } from '@nestjs/common';
import Fraction from 'fraction.js';
import type { AnswerChecker } from './answer-checker';
import type { CheckResult } from '../tutor.types';

export const EXACT_CHECKER_ID = 'exact' as const;
/** Rule revision for units, thousands separators, lists and leading-dot decimals. */
export const EXACT_CHECKER_VERSION = 'exact@2' as const;

const SPACED_UNIT =
  /^(.*?)(?:\s+)(cm|mm|km|kg|mg|ml|m|g|l|s|sec|secs|second|seconds|min|mins|minute|minutes|hr|hrs|hour|hours|rs|in|ft|deg|degree|degrees)$/i;
const ATTACHED_UNIT = /^(.*?\d)\s*(cm|mm|km|kg|mg|ml)$/i;
const INTERNATIONAL_GROUP = /^\d{1,3}(,\d{3})+(\.\d+)?$/;
const INDIAN_GROUP = /^\d{1,2}(,\d{2})*,\d{3}(\.\d+)?$/;

type Parsed =
  | { kind: 'number'; value: Fraction }
  | { kind: 'list'; values: Fraction[] }
  | { kind: 'tuple'; values: Fraction[] }
  | { kind: 'map'; entries: Array<{ key: string; value: Fraction }> }
  | { kind: 'linear'; key: string }
  | { kind: 'unparsed' };

/**
 * Numeric, fraction and simple-linear checker (exact@2).
 *
 * Units, including `%`:
 * - `%` is a unit, not a divide-by-100. Expected "50%" and given "50" match,
 *   with unitNote `missing`. Expected "50" and given "50%" match, with
 *   unitNote `extra`. "50%" does not equal 0.5.
 * - Both sides name a unit and the units differ → unparseable, reason
 *   `unit_mismatch`. The ladder holds. No unit conversion in v1.
 * - A unit on only one side still compares the numbers and records unitNote.
 *
 * Thousands separators are one number only when the peeled body has no
 * whitespace at all and matches 1,000 / 10,000 or the Indian 1,00,000 form.
 * A comma followed by a space is a list separator. A comma list that still
 * looks like a split group (`1,000, 2,000`) is unparseable.
 *
 * `x=2, y=3` is a map (order does not matter, names do). `(2, 3)` is an
 * ordered tuple. `2, 3` is an unordered list of bare values. Different
 * collection forms are unparseable with reason `form_mismatch`. A number
 * compared with a collection stays `incorrect`.
 *
 * Algebraic equivalence beyond a normalised linear string is rejected.
 */
@Injectable()
export class ExactAnswerChecker implements AnswerChecker {
  readonly id = EXACT_CHECKER_ID;
  readonly version = EXACT_CHECKER_VERSION;

  canCheck(expected: string): boolean {
    return parseSide(expected).parsed.kind !== 'unparsed';
  }

  check(
    expected: string,
    given: string,
    target: 'original' | 'parallel' = 'original',
  ): CheckResult {
    const exp = parseSide(expected);
    const base = {
      target,
      checker: this.id,
      checkerVersion: this.version,
    };
    if (exp.parsed.kind === 'unparsed') {
      return { ...base, verdict: 'unparseable', normalizedGiven: null };
    }
    const giv = parseSide(given);
    if (giv.parsed.kind === 'unparsed') {
      return { ...base, verdict: 'unparseable', normalizedGiven: null };
    }
    const normalizedGiven = normalized(giv.parsed);
    if (exp.unit && giv.unit && exp.unit !== giv.unit) {
      return {
        ...base,
        verdict: 'unparseable',
        reason: 'unit_mismatch',
        normalizedGiven,
      };
    }
    if (formMismatch(exp.parsed, giv.parsed)) {
      return {
        ...base,
        verdict: 'unparseable',
        reason: 'form_mismatch',
        normalizedGiven,
      };
    }
    const unitNote =
      exp.unit && !giv.unit ? 'missing' : !exp.unit && giv.unit ? 'extra' : undefined;
    return {
      ...base,
      verdict: sameParsed(exp.parsed, giv.parsed) ? 'correct' : 'incorrect',
      normalizedGiven,
      ...(unitNote ? { unitNote } : {}),
    };
  }
}

function unify(raw: string): string {
  return String(raw ?? '')
    .trim()
    .replace(/[−–—]/g, '-')
    .replace(/[×]/g, '*')
    .replace(/[÷]/g, '/')
    .replace(/\\times/g, '*')
    .replace(/\\div/g, '/')
    .replace(/\\dfrac/g, '\\frac')
    .replace(/\\tfrac/g, '\\frac');
}

function peelUnit(raw: string): { body: string; unit: string | null } {
  const s = unify(raw);
  const percent = s.match(/^(.*\d)\s*%$/);
  if (percent && percent[1].trim()) return { body: percent[1].trim(), unit: '%' };
  const spaced = s.match(SPACED_UNIT);
  if (spaced && spaced[1].trim()) return { body: spaced[1].trim(), unit: spaced[2].toLowerCase() };
  const attached = s.match(ATTACHED_UNIT);
  if (attached && attached[1].trim()) {
    return { body: attached[1].trim(), unit: attached[2].toLowerCase() };
  }
  return { body: s, unit: null };
}

function collapseThousands(body: string): string {
  if (/\s/.test(body)) return body;
  if (INTERNATIONAL_GROUP.test(body) || INDIAN_GROUP.test(body)) return body.replace(/,/g, '');
  return body;
}

function stripAssignment(body: string): string {
  const match = body.match(/^[a-zA-Z]\s*=\s*(.+)$/);
  return match ? match[1].trim() : body;
}

function parseNumericBody(body: string): Fraction | null {
  const spaced = stripAssignment(body).replace(/\s+/g, ' ').trim();
  if (!spaced) return null;
  const latex = spaced.match(/^([+-])?\\frac\{([+-]?\d+)\}\{([+-]?\d+)\}$/);
  if (latex) {
    const sign = latex[1] === '-' ? -1 : 1;
    const denominator = Number(latex[3]);
    if (!denominator) return null;
    return new Fraction(sign * Number(latex[2]), denominator);
  }
  const mixed = spaced.match(/^([+-])?(\d+)\s+(\d+)\s*\/\s*(\d+)$/);
  if (mixed) {
    const sign = mixed[1] === '-' ? -1 : 1;
    const whole = Number(mixed[2]);
    const numerator = Number(mixed[3]);
    const denominator = Number(mixed[4]);
    if (!denominator) return null;
    return new Fraction(sign * (whole * denominator + numerator), denominator);
  }
  const compact = spaced.replace(/\s+/g, '');
  const fraction = compact.match(/^([+-]?\d+)\/([+-]?\d+)$/);
  if (fraction) {
    const denominator = Number(fraction[2]);
    if (!denominator) return null;
    return new Fraction(Number(fraction[1]), denominator);
  }
  if (/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(compact)) {
    try {
      return new Fraction(compact);
    } catch {
      return null;
    }
  }
  return null;
}

function linearKey(body: string): string | null {
  let text = stripAssignment(body).toLowerCase().replace(/\s+/g, '');
  text = text.replace(/(\d)\*([a-z])/g, '$1$2');
  if (/^[+-]?(?:\d+(?:\.\d+)?)?[a-z](?:[+-]\d+(?:\.\d+)?)?$/.test(text)) return text;
  return null;
}

function parseBinding(part: string): { key: string; value: Fraction } | null {
  const match = part.trim().match(/^([a-zA-Z])\s*=\s*(.+)$/);
  if (!match) return null;
  const value = parseNumericBody(match[2]);
  if (!value) return null;
  return { key: match[1].toLowerCase(), value };
}

function splitThousandsFragment(parts: string[]): boolean {
  for (let i = 0; i < parts.length - 1; i += 1) {
    const left = parts[i].replace(/\s+/g, '');
    const right = parts[i + 1].replace(/\s+/g, '');
    // A spaced "1, 000" is an ambiguous thousands split. "3, 500" is a list.
    if (/^\d{1,3}$/.test(left) && /^0\d{2}(?:\.\d+)?$/.test(right)) return true;
  }
  return false;
}

function parseComma(body: string, unit: string | null): { parsed: Parsed; unit: string | null } {
  const parts = body
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length < 2) return { parsed: { kind: 'unparsed' }, unit };
  if (splitThousandsFragment(parts)) return { parsed: { kind: 'unparsed' }, unit };
  const bindings = parts.map((part) => parseBinding(part));
  if (bindings.every((binding) => binding)) {
    return {
      parsed: { kind: 'map', entries: bindings as Array<{ key: string; value: Fraction }> },
      unit,
    };
  }
  if (bindings.some((binding) => binding)) return { parsed: { kind: 'unparsed' }, unit };
  const values: Fraction[] = [];
  for (const part of parts) {
    const value = parseNumericBody(part);
    if (!value) return { parsed: { kind: 'unparsed' }, unit };
    values.push(value);
  }
  return { parsed: { kind: 'list', values }, unit };
}

function parseSide(raw: string): { parsed: Parsed; unit: string | null } {
  const peeled = peelUnit(raw);
  const body = collapseThousands(peeled.body);
  const unit = peeled.unit;
  if (body.startsWith('(') && body.endsWith(')')) {
    const inner = body.slice(1, -1).trim();
    if (!inner.includes(',')) return { parsed: { kind: 'unparsed' }, unit };
    const parsed = parseComma(inner, unit);
    if (parsed.parsed.kind !== 'list') return { parsed: { kind: 'unparsed' }, unit };
    return { parsed: { kind: 'tuple', values: parsed.parsed.values }, unit };
  }
  if (body.includes(',')) return parseComma(body, unit);
  const numeric = parseNumericBody(body);
  if (numeric) return { parsed: { kind: 'number', value: numeric }, unit };
  const linear = linearKey(body);
  if (linear) return { parsed: { kind: 'linear', key: linear }, unit };
  return { parsed: { kind: 'unparsed' }, unit };
}

function formatFraction(value: Fraction): string {
  const numerator = value.s * value.n;
  if (value.d === 1) return String(numerator);
  return `${numerator}/${value.d}`;
}

function listKey(values: Fraction[]): string {
  return [...values]
    .sort((a, b) => a.valueOf() - b.valueOf())
    .map(formatFraction)
    .join(',');
}

function normalized(parsed: Parsed): string | null {
  if (parsed.kind === 'number') return formatFraction(parsed.value);
  if (parsed.kind === 'list') return listKey(parsed.values);
  if (parsed.kind === 'tuple') return `(${parsed.values.map(formatFraction).join(',')})`;
  if (parsed.kind === 'map') {
    return [...parsed.entries]
      .sort((a, b) => a.key.localeCompare(b.key))
      .map((entry) => `${entry.key}=${formatFraction(entry.value)}`)
      .join(',');
  }
  if (parsed.kind === 'linear') return parsed.key;
  return null;
}

function sameValues(left: Fraction[], right: Fraction[], ordered: boolean): boolean {
  if (left.length !== right.length) return false;
  const a = ordered ? left : [...left].sort((x, y) => x.valueOf() - y.valueOf());
  const b = ordered ? right : [...right].sort((x, y) => x.valueOf() - y.valueOf());
  return a.every((value, index) => value.equals(b[index]));
}

function formMismatch(expected: Parsed, given: Parsed): boolean {
  const collections = new Set(['list', 'tuple', 'map']);
  return (
    collections.has(expected.kind) && collections.has(given.kind) && expected.kind !== given.kind
  );
}

function sameParsed(expected: Parsed, given: Parsed): boolean {
  if (expected.kind === 'number' && given.kind === 'number')
    return expected.value.equals(given.value);
  if (expected.kind === 'list' && given.kind === 'list')
    return sameValues(expected.values, given.values, false);
  if (expected.kind === 'tuple' && given.kind === 'tuple') {
    return sameValues(expected.values, given.values, true);
  }
  if (expected.kind === 'map' && given.kind === 'map') {
    if (expected.entries.length !== given.entries.length) return false;
    const right = new Map(given.entries.map((entry) => [entry.key, entry.value]));
    return expected.entries.every((entry) => right.get(entry.key)?.equals(entry.value) === true);
  }
  if (expected.kind === 'linear' && given.kind === 'linear') return expected.key === given.key;
  return false;
}
