import { readFileSync } from 'fs';
import { join } from 'path';
import { TutorContentUnavailable } from '../tutor.errors';
import type { DiagnosisPacketV0 } from '../tutor.types';
import {
  FIXTURE_ANSWER,
  FIXTURE_PARALLEL_ANSWER,
  FixtureRungContentProvider,
} from './fixture-rung-content.provider';

function packet(questionNumber: string): DiagnosisPacketV0 {
  return {
    version: 'diagnosis@0',
    submissionId: 'sub',
    questionNumber,
    sourceHash: 'abc',
    target: { kind: 'final_answer', stepId: null, quote: null, reason: null, criterion: null },
    errorType: 'unclear',
    errorTypeCandidate: 'unclear',
    quoteMatched: false,
    errorTypeEvidence: [],
    confidence: 0.5,
    misconceptionCandidate: null,
    strengths: [],
    language: 'en',
    classLevel: 8,
  };
}

describe('FixtureRungContentProvider', () => {
  const provider = new FixtureRungContentProvider();
  const env = { NODE_ENV: process.env.NODE_ENV, JEST_WORKER_ID: process.env.JEST_WORKER_ID };

  afterEach(() => {
    process.env.NODE_ENV = env.NODE_ENV;
    if (env.JEST_WORKER_ID == null) delete process.env.JEST_WORKER_ID;
    else process.env.JEST_WORKER_ID = env.JEST_WORKER_ID;
  });

  it('throws for an unknown question when the test fallback is off', () => {
    process.env.NODE_ENV = 'production';
    delete process.env.JEST_WORKER_ID;
    expect(() => provider.get({ packet: packet('999'), finalAnswer: '5' })).toThrow(
      TutorContentUnavailable,
    );
  });

  it('serves the canonical fixture without putting answers in the prose', () => {
    const content = provider.get({ packet: packet('1'), finalAnswer: '999' });
    expect(content.answer.value).toBe(FIXTURE_ANSWER);
    expect(content.parallel?.answer.value).toBe(FIXTURE_PARALLEL_ANSWER);
    const prose = [
      content.targetedQuestion.text,
      content.hint.text,
      content.workedStep.text,
      content.workedStep.whyPrompt,
      content.parallel?.question.text,
    ].join('\n');
    expect(prose).not.toContain(FIXTURE_ANSWER);
    expect(prose).not.toContain(FIXTURE_PARALLEL_ANSWER);
  });

  it('migration SQL creates the tutor tables and does not alter existing ones', () => {
    const sql = readFileSync(
      join(__dirname, '../../../../prisma/migrations/20260929120000_add_tutor_core/migration.sql'),
      'utf8',
    );
    expect(sql).toContain('CREATE TABLE "TutorAccess"');
    expect(sql).toContain('CREATE TABLE "TutorSession"');
    expect(sql).toContain('CREATE TABLE "TutorTurn"');
    expect(sql).not.toMatch(/\bALTER\b/i);
  });
});
