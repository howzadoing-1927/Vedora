import { Injectable } from '@nestjs/common';
import Fraction from 'fraction.js';
import type { AnswerChecker } from './answer-checker';
import type { CheckResult } from '../tutor.types';

export const EXACT_CHECKER_ID = 'exact@1' as const;

const SPACED_UNIT =
  /^(.*?)(?:\s+)(cm|mm|km|kg|mg|ml|m|g|l|s|sec|secs|second|seconds|min|mins|minute|minutes|hr|hrs|hour|hours|rs|in|ft|deg|degree|degrees)$/i;
const ATTACHED_UNIT = /^(.*?\d)\s*(cm|mm|km|kg|mg|ml)$/i;

type Parsed =
  | { kind: 'number'; value: Fraction }
  | { kind: 'list'; values: Fraction[] }
  | { kind: 'linear'; key: string }
  | { kind: 'unparsed' };

/**
 * Numeric, fraction and simple-linear checker.
 * Algebraic equivalence beyond a normalised string is rejected (canCheck false
 * when the expected answer itself is not a supported form).
 *
 * A trailing unit is part of canCheck when the body is numeric. If both sides
 * name a unit, the units must match. If only one side names a unit, the numbers
 * are still compared so "5 cm" is eligible and a student writing "5" can match.
 */
@Injectable()
export class ExactAnswerChecker implements AnswerChecker {
  readonly id = EXACT_CHECKER_ID;

  canCheck(expected: string): boolean {
    return parseSide(expected).parsed.kind !== 'unparsed';
  }

  check(
    expected: string,
    given: string,
    target: 'original' | 'parallel' = 'original',
  ): CheckResult {
    const exp = parseSide(expected);
    if (exp.parsed.kind === 'unparsed') {
      return { target, verdict: 'unparseable', checker: this.id, normalizedGiven: null };
    }
    const giv = parseSide(given);
    if (giv.parsed.kind === 'unparsed') {
      return { target, verdict: 'unparseable', checker: this.id, normalizedGiven: null };
    }
    const normalizedGiven = normalized(giv.parsed);
    if (exp.unit && giv.unit && exp.unit !== giv.unit) {
      return { target, verdict: 'incorrect', checker: this.id, normalizedGiven };
    }
    return {
      target,
      verdict: sameParsed(exp.parsed, giv.parsed) ? 'correct' : 'incorrect',
      checker: this.id,
      normalizedGiven,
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
  const spaced = s.match(SPACED_UNIT);
  if (spaced && spaced[1].trim()) {
    return { body: spaced[1].trim(), unit: spaced[2].toLowerCase() };
  }
  const attached = s.match(ATTACHED_UNIT);
  if (attached && attached[1].trim()) {
    return { body: attached[1].trim(), unit: attached[2].toLowerCase() };
  }
  return { body: s, unit: null };
}

function stripAssignment(body: string): string {
  const match = body.match(/^[a-zA-Z]\s*=\s*(.+)$/);
  return match ? match[1].trim() : body;
}

function parseNumericBody(body: string): Fraction | null {
  const spaced = stripAssignment(body).replace(/\s+/g, ' ').trim();
  if (!spaced) return null;
  const percent = spaced.match(/^([+-]?\d+(?:\.\d+)?)\s*%$/);
  if (percent) {
    try {
      return new Fraction(percent[1]).div(100);
    } catch {
      return null;
    }
  }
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
  if (/^[+-]?\d+(?:\.\d+)?$/.test(compact)) {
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

function parseSide(raw: string): { parsed: Parsed; unit: string | null } {
  const { body, unit } = peelUnit(raw);
  if (body.includes(',')) {
    const parts = body
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean);
    if (parts.length >= 2) {
      const values: Fraction[] = [];
      for (const part of parts) {
        const value = parseNumericBody(part);
        if (!value) return { parsed: { kind: 'unparsed' }, unit };
        values.push(value);
      }
      return { parsed: { kind: 'list', values }, unit };
    }
  }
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
  if (parsed.kind === 'linear') return parsed.key;
  return null;
}

function sameParsed(expected: Parsed, given: Parsed): boolean {
  if (expected.kind === 'number' && given.kind === 'number')
    return expected.value.equals(given.value);
  if (expected.kind === 'list' && given.kind === 'list') {
    if (expected.values.length !== given.values.length) return false;
    const left = [...expected.values].sort((a, b) => a.valueOf() - b.valueOf());
    const right = [...given.values].sort((a, b) => a.valueOf() - b.valueOf());
    return left.every((value, index) => value.equals(right[index]));
  }
  if (expected.kind === 'linear' && given.kind === 'linear') return expected.key === given.key;
  return false;
}
