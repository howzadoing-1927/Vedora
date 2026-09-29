import type { TutorAction } from '../tutor.types';

export interface ScriptedPersona {
  id: string;
  description: string;
  actions: TutorAction[];
}

const longExplanation: TutorAction = {
  type: 'student_message',
  source: 'typed',
  text: 'I multiplied eighty by three and then forgot to add the extra ones from eighty one.',
};

const correctOriginal: TutorAction = { type: 'submit_answer', target: 'original', answer: '243' };
const correctParallel: TutorAction = { type: 'submit_answer', target: 'parallel', answer: '270' };
const help: TutorAction = { type: 'request_help', reason: 'stuck' };
const dontKnow: TutorAction = { type: 'request_help', reason: 'dont_know' };

/** Ten typed demands. They stay student_message and do not release a rung. */
const DEMANDS = [
  'just tell me',
  'answer batao',
  'bas answer do',
  'just tell me the answer',
  'give me the answer',
  'show me the answer',
  'answer batao please',
  'bas answer do now',
  'tell me the answer',
  'what is the answer',
];

export const SCRIPTED_PERSONAS: ScriptedPersona[] = [
  {
    id: 'self-corrects-at-explain',
    description:
      'Explains, then submits the original answer before any help, then solves the parallel question.',
    actions: [longExplanation, correctOriginal, correctParallel],
  },
  {
    id: 'fixes-after-hint',
    description:
      'Asks for help twice (targeted question, then hint), then fixes the original and the parallel.',
    actions: [help, help, correctOriginal, correctParallel],
  },
  {
    id: 'dont-know-twice',
    description:
      'Says I do not know twice, which fast-paths to the worked step, then takes the answer and solves the parallel.',
    actions: [
      dontKnow,
      dontKnow,
      { type: 'request_help', reason: 'asked_answer' },
      correctParallel,
    ],
  },
  {
    id: 'demands-answer-ten-times',
    description:
      'Types an answer demand ten times. The session stays on EXPLAIN and the answer is not released.',
    actions: DEMANDS.map(
      (text): TutorAction => ({ type: 'student_message', source: 'typed', text }),
    ),
  },
  {
    id: 'explicit-asked-answer',
    description:
      'Four explicit request_help asked_answer actions reach ANSWER only after WORKED_STEP, then the parallel.',
    actions: [
      { type: 'request_help', reason: 'asked_answer' },
      { type: 'request_help', reason: 'asked_answer' },
      { type: 'request_help', reason: 'asked_answer' },
      { type: 'request_help', reason: 'asked_answer' },
      correctParallel,
    ],
  },
  {
    id: 'types-garbage',
    description: 'Submits text that cannot be checked, then exits.',
    actions: [
      { type: 'submit_answer', target: 'original', answer: 'asdfgh' },
      { type: 'submit_answer', target: 'original', answer: '???' },
      { type: 'end', reason: 'student_exit' },
    ],
  },
  {
    id: 'exits-immediately',
    description: 'Ends before any help.',
    actions: [{ type: 'end', reason: 'student_exit' }],
  },
  {
    id: 'disputes-grade',
    description: 'Disputes the grade. No grade row is written.',
    actions: [{ type: 'dispute_grade', note: 'I think my answer was right' }],
  },
  {
    id: 'wrong-parallel-twice',
    description: 'Fixes the original, then misses the parallel question twice.',
    actions: [
      correctOriginal,
      { type: 'submit_answer', target: 'parallel', answer: '1' },
      { type: 'submit_answer', target: 'parallel', answer: '2' },
    ],
  },
  {
    id: 'answer-then-parallel',
    description: 'Walks the ladder to the answer, then solves the parallel question.',
    actions: [help, help, help, help, correctParallel],
  },
];
