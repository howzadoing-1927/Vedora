import { BadGatewayException, BadRequestException, Injectable } from '@nestjs/common';
import { CorrectorService } from '../../assignment-grading/corrector.service';
import { KbQuestionRepository } from '../../kb/kb-question.repository';
import { classifyKbRowToSectionType } from '../quick-worksheet/candidate-ranker';
import { TeacherClassroomService } from '../teacher-classroom.service';
import type { SolutionLabDiscussDto, SolutionLabSolveDto } from '../dto/solution-lab.dto';
import { formatLabQuestionText } from './format-lab-question';

const SECTION_MARKS: Record<string, number> = {
  mcq: 1,
  very_short: 2,
  short: 3,
  long: 5,
  case_study: 5,
};

export type SolutionLabConcept = { name: string; whyUsed: string };

export type SolutionLabSolveResult = {
  questionId: string;
  questionText: string;
  bankAnswer: string | null;
  preset: string;
  solution: string;
  finalAnswer: string | null;
  keyIdea: string | null;
  concepts: SolutionLabConcept[];
  elapsedMs: number;
};

function classLevelNumber(gradeLevel: string | null | undefined): number | null {
  const match = String(gradeLevel ?? '').match(/(\d{1,2})/);
  return match ? Number(match[1]) : null;
}

@Injectable()
export class SolutionLabService {
  constructor(
    private readonly classroom: TeacherClassroomService,
    private readonly kbRepo: KbQuestionRepository,
    private readonly corrector: CorrectorService,
  ) {}

  async presets(userId: string, classId: string) {
    const classRoom = await this.classroom.getAccessibleClass(userId, classId);
    try {
      return await this.corrector.labPresets(classRoom.subject);
    } catch (error) {
      throw new BadGatewayException((error as Error).message || 'Solution lab presets are unavailable.');
    }
  }

  async solve(userId: string, classId: string, dto: SolutionLabSolveDto): Promise<SolutionLabSolveResult> {
    const classRoom = await this.classroom.getAccessibleClass(userId, classId);
    const rows = await this.kbRepo.fetchQuestionsByIds([dto.questionId]);
    const row = rows[0];
    if (!row || row.id !== dto.questionId) {
      throw new BadRequestException('That question is no longer in the bank.');
    }

    const formatted = formatLabQuestionText(row);
    if (formatted.failed || !formatted.text.trim()) {
      throw new BadRequestException('This question cannot be shown. Pick another.');
    }

    const section = classifyKbRowToSectionType(row);
    const maxMarks = dto.maxMarks ?? (section ? SECTION_MARKS[section] : undefined) ?? 3;
    const payload = {
      preset: dto.preset,
      instructions: dto.instructions,
      question: formatted.text,
      classLevel: classLevelNumber(classRoom.gradeLevel),
      maxMarks,
      subject: classRoom.subject,
    };

    try {
      const solved = await this.corrector.labSolve(payload);
      return {
        questionId: row.id,
        questionText: formatted.text,
        bankAnswer: row.answer ?? null,
        preset: solved.preset,
        solution: solved.solution,
        finalAnswer: solved.finalAnswer ?? null,
        keyIdea: solved.keyIdea ?? null,
        concepts: solved.concepts ?? [],
        elapsedMs: solved.elapsedMs ?? 0,
      };
    } catch (error) {
      throw new BadGatewayException((error as Error).message || 'Solution lab could not generate a solution.');
    }
  }

  async discuss(userId: string, classId: string, dto: SolutionLabDiscussDto) {
    await this.classroom.getAccessibleClass(userId, classId);
    const payload = {
      question: dto.questionText,
      solution: dto.solution,
      finalAnswer: dto.finalAnswer ?? null,
      keyIdea: dto.keyIdea ?? null,
      concepts: dto.concepts,
      tappedConcept: dto.tappedConcept ?? null,
      messages: dto.messages,
    };
    try {
      return await this.corrector.labDiscuss(payload);
    } catch (error) {
      throw new BadGatewayException((error as Error).message || 'Solution lab could not reply.');
    }
  }
}
