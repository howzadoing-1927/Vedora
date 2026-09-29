import { Injectable } from '@nestjs/common';
import { TutorContentUnavailable } from '../tutor.errors';
import type { PreparedRungContent } from '../tutor.types';
import type { RungContentProvider, RungContentRequest } from './rung-content.provider';

/** Canonical eval answer. Fixture prose must not contain this string. */
export const FIXTURE_ANSWER = '243';
/** Canonical parallel answer. Fixture prose must not contain this string. */
export const FIXTURE_PARALLEL_ANSWER = '270';

export const FIXTURE_COPY = {
  targeted: 'Which two values did you multiply in this line?',
  hint: 'Look at the multiplication on that line. Which product should you recompute?',
  worked:
    'Multiply the tens part and the ones part separately, then add those products. Why does splitting the factor this way still give the same total?',
  why: 'Why does splitting the factor this way still give the same total?',
  parallelQuestion: 'What is thirty times nine?',
  slipTargeted:
    'Try splitting the multiplication, for example eighty times three plus one times three. What does each part give?',
  slipHint: 'The exact operation here is multiplication. Which product should you recompute?',
} as const;

@Injectable()
export class FixtureRungContentProvider implements RungContentProvider {
  private readonly allowFallback: boolean;

  /** Fallback is off unless a test passes `{ allowFallback: true }`. Nest uses the default. */
  constructor(options?: { allowFallback?: boolean }) {
    this.allowFallback = options?.allowFallback === true;
  }

  get(request: RungContentRequest): PreparedRungContent {
    const key = request.packet.questionNumber;
    const known = FIXTURES[key];
    if (known) return cloneFor(request, known);
    if (this.allowFallback) {
      const answer = request.finalAnswer?.trim() || FIXTURE_ANSWER;
      return buildFixtureContent(answer, { slip: request.packet.errorType === 'slip' });
    }
    throw new TutorContentUnavailable();
  }
}

const FIXTURES: Record<string, PreparedRungContent> = {
  'fixture-243': buildFixtureContent(FIXTURE_ANSWER),
  'fixture-slip': buildFixtureContent(FIXTURE_ANSWER, { slip: true }),
  'fixture-no-parallel': buildFixtureContent(FIXTURE_ANSWER, { parallel: false }),
  'fixture-unverified': buildFixtureContent(FIXTURE_ANSWER, { parallel: 'unverified' }),
};

export function buildFixtureContent(
  answer: string,
  options?: { parallel?: boolean | 'unverified'; slip?: boolean },
): PreparedRungContent {
  const slip = options?.slip === true;
  const parallelMode = options?.parallel ?? true;
  return {
    version: 'rung-content@0',
    source: 'fixture',
    targetedQuestion: {
      text: slip ? FIXTURE_COPY.slipTargeted : FIXTURE_COPY.targeted,
    },
    hint: { text: slip ? FIXTURE_COPY.slipHint : FIXTURE_COPY.hint },
    workedStep: {
      text: 'Multiply the tens part and the ones part separately, then add those products.',
      whyPrompt: FIXTURE_COPY.why,
    },
    answer: { value: answer },
    parallel:
      parallelMode === false
        ? null
        : {
            question: { text: FIXTURE_COPY.parallelQuestion },
            answer: { value: FIXTURE_PARALLEL_ANSWER },
            verified: parallelMode !== 'unverified',
          },
  };
}

function cloneFor(request: RungContentRequest, content: PreparedRungContent): PreparedRungContent {
  if (request.packet.errorType !== 'slip') return content;
  return buildFixtureContent(content.answer.value, {
    slip: true,
    parallel: content.parallel == null ? false : content.parallel.verified ? true : 'unverified',
  });
}
