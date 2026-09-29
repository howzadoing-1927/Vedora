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

  it('throws for question 1 even when the process looks like a test', () => {
    process.env.NODE_ENV = 'test';
    process.env.JEST_WORKER_ID = '1';
    expect(() => provider.get({ packet: packet('1'), finalAnswer: '243' })).toThrow(
      TutorContentUnavailable,
    );
    delete process.env.JEST_WORKER_ID;
  });

  it('uses finalAnswer only when the caller opts into fallback', () => {
    const fallback = new FixtureRungContentProvider({ allowFallback: true });
    expect(fallback.get({ packet: packet('999'), finalAnswer: '5' }).answer.value).toBe('5');
  });

  it('serves the canonical fixture without putting answers in the prose', () => {
    const content = provider.get({ packet: packet('fixture-243'), finalAnswer: '999' });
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
    const index = readFileSync(
      join(
        __dirname,
        '../../../../prisma/migrations/20260930090000_tutor_one_active_session/migration.sql',
      ),
      'utf8',
    );
    expect(index).toContain('CREATE UNIQUE INDEX "TutorSession_one_active_idx"');
    expect(index).not.toMatch(/\bALTER\b/i);
  });
});
