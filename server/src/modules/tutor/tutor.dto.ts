import { BadRequestException } from '@nestjs/common';
import {
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Min,
  MinLength,
} from 'class-validator';
import { TUTOR_POLICY_V1 } from './policy/policy.v1';
import type { TutorAction } from './tutor.types';

export class EligibilityQueryDto {
  @IsUUID()
  submissionId!: string;

  @IsOptional()
  @IsIn(['en', 'hinglish'])
  style?: 'en' | 'hinglish';
}

export class CreateTutorSessionDto {
  @IsUUID()
  submissionId!: string;

  @IsString()
  @MinLength(1)
  questionNumber!: string;

  @IsIn(['text'])
  channel!: 'text';

  @IsOptional()
  @IsIn(['en', 'hinglish'])
  style?: 'en' | 'hinglish';
}

export class TutorActionBodyDto {
  @IsObject()
  action!: Record<string, unknown>;

  @IsInt()
  @Min(0)
  expectedVersion!: number;
}

export class EndTutorSessionDto {
  @IsIn(['student_exit', 'timeout', 'error'])
  reason!: 'student_exit' | 'timeout' | 'error';
}

const HELP = new Set(['stuck', 'dont_know', 'asked_hint', 'asked_answer']);

export function parseTutorAction(value: unknown): TutorAction {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new BadRequestException('action must be an object');
  }
  const action = value as Record<string, unknown>;
  switch (action.type) {
    case 'student_message': {
      if (typeof action.text !== 'string')
        throw new BadRequestException('action.text must be a string');
      if (action.source !== 'typed' && action.source !== 'asr') {
        throw new BadRequestException('action.source must be typed or asr');
      }
      const parsed: TutorAction = {
        type: 'student_message',
        text: bounded(action.text, TUTOR_POLICY_V1.limits.maxTextChars),
        source: action.source,
      };
      if (action.asrConfidence != null) {
        if (typeof action.asrConfidence !== 'number') {
          throw new BadRequestException('action.asrConfidence must be a number');
        }
        parsed.asrConfidence = action.asrConfidence;
      }
      return parsed;
    }
    case 'request_help': {
      if (typeof action.reason !== 'string' || !HELP.has(action.reason)) {
        throw new BadRequestException('action.reason is not a help reason');
      }
      return {
        type: 'request_help',
        reason: action.reason as 'stuck' | 'dont_know' | 'asked_hint' | 'asked_answer',
      };
    }
    case 'submit_answer': {
      if (action.target !== 'original' && action.target !== 'parallel') {
        throw new BadRequestException('action.target must be original or parallel');
      }
      if (typeof action.answer !== 'string')
        throw new BadRequestException('action.answer must be a string');
      return {
        type: 'submit_answer',
        target: action.target,
        answer: bounded(action.answer, TUTOR_POLICY_V1.limits.maxAnswerChars),
      };
    }
    case 'request_parallel':
      return { type: 'request_parallel' };
    case 'silence_timeout': {
      if (action.kind !== 'nudge' && action.kind !== 'pause') {
        throw new BadRequestException('action.kind must be nudge or pause');
      }
      return { type: 'silence_timeout', kind: action.kind };
    }
    case 'dispute_grade': {
      const parsed: TutorAction = { type: 'dispute_grade' };
      if (action.note != null) {
        if (typeof action.note !== 'string')
          throw new BadRequestException('action.note must be a string');
        parsed.note = bounded(action.note, TUTOR_POLICY_V1.limits.maxNoteChars);
      }
      return parsed;
    }
    case 'end': {
      if (
        action.reason !== 'student_exit' &&
        action.reason !== 'timeout' &&
        action.reason !== 'error'
      ) {
        throw new BadRequestException('action.reason must be student_exit, timeout, or error');
      }
      return { type: 'end', reason: action.reason };
    }
    default:
      throw new BadRequestException('action.type is not supported');
  }
}

/** Drop C0 controls and DEL, keeping newline and tab, then reject anything still over the policy cap. */
function bounded(value: string, max: number): string {
  const cleaned = value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
  if (cleaned.length > max) throw new BadRequestException({ reason: 'too_long' });
  return cleaned;
}
