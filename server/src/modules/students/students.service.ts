import { BadRequestException, Injectable, ForbiddenException, NotFoundException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { MasteryTrajectoryService } from '../mastery/mastery-trajectory.service';
import { ErrorPatternService } from '../mastery/error-pattern.service';
import { KbQuestionRepository } from '../kb/kb-question.repository';
import { KbQuickCanonicalRepository } from '../kb/kb-quick-canonical.repository';
import { PyqGradingService } from '../pyq/pyq-grading.service';
import { PyqRepository } from '../pyq/pyq.repository';

/**
 * StudentsService — 명세서 §5 `/students/:studentId/...` 패턴의 권한 분리.
 *
 *   접근 규칙:
 *     - 자기 자신 (requester.id == studentId)  → 항상 허용
 *     - TEACHER : 같은 tenantId 의 STUDENT 만   → 허용
 *     - PARENT  : childOfUserId == studentId    → 허용
 *     - ADMIN   : 모두 허용
 *     - 그 외   → ForbiddenException
 *
 *   teacher/parent 가 학생 데이터를 보려면 매번 권한 게이트를 거친다.
 */
@Injectable()
export class StudentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly trajectory: MasteryTrajectoryService,
    private readonly errorPattern: ErrorPatternService,
    private readonly kbQuickCanonical: KbQuickCanonicalRepository,
    private readonly kbRepo: KbQuestionRepository,
    private readonly pyq: PyqRepository,
    private readonly pyqGrading: PyqGradingService,
  ) {}

  async listStudyPyqs(userId: string, requestedClass?: string | null) {
    const classLevel = await this.studyClassLevelFor(userId, requestedClass);
    const papers = await this.pyq.listPapers(classLevel);
    if (!papers.length) return papers;
    const attempts = await this.prisma.pyqAttempt.findMany({
      where: {
        studentId: userId,
        source: 'paper',
        classLevel,
        gradingStatus: 'COMPLETED',
        paperId: { in: papers.map((paper) => paper.id) },
      },
      orderBy: { gradedAt: 'desc' },
      select: { id: true, paperId: true, studentReport: true },
    });
    const latest = new Map<string, { id: string; scoreEarned: number; scorePossible: number }>();
    for (const attempt of attempts) {
      if (!attempt.paperId || latest.has(attempt.paperId)) continue;
      const report = attempt.studentReport as { scoreEarned?: number; scorePossible?: number } | null;
      latest.set(attempt.paperId, {
        id: attempt.id,
        scoreEarned: typeof report?.scoreEarned === 'number' ? report.scoreEarned : 0,
        scorePossible: typeof report?.scorePossible === 'number' ? report.scorePossible : 0,
      });
    }
    return papers.map((paper) => ({
      ...paper,
      attempt: latest.get(paper.id) ?? null,
    }));
  }

  async getStudyPyq(userId: string, paperId: string, requestedClass?: string | null) {
    const paper = await this.pyq.getPaper(await this.studyClassLevelFor(userId, requestedClass), paperId);
    if (!paper) throw new NotFoundException('Past paper not found');
    return paper;
  }

  async listStudyPyqChapters(userId: string, requestedClass?: string | null) {
    return this.pyq.listChapters(await this.studyClassLevelFor(userId, requestedClass));
  }

  async listStudyPyqChapterQuestions(userId: string, chapterId: string, requestedClass?: string | null) {
    return this.pyq.questionsForChapter(await this.studyClassLevelFor(userId, requestedClass), chapterId);
  }

  async listStudyPyqQuestions(userId: string, ids: string[], requestedClass?: string | null) {
    return this.pyq.questionsByIds(await this.studyClassLevelFor(userId, requestedClass), ids);
  }

  async saveStudyPyqSolution(
    userId: string,
    questionId: string,
    input: { solution: string; finalAnswer: string; keyIdea?: string | null; classLevel?: string | null },
  ) {
    if (!input.solution.trim() && !input.finalAnswer.trim()) {
      throw new BadRequestException('Write the working or the final answer before saving');
    }
    const saved = await this.pyq.saveEditedSolution(
      await this.studyClassLevelFor(userId, input.classLevel),
      questionId,
      input,
    );
    if (!saved) throw new NotFoundException('Past paper question not found');
    return saved.solution;
  }

  async submitStudyPyqAttempt(
    userId: string,
    input: {
      source: string;
      paperId?: string | null;
      questionIds: string[];
      mode: string;
      pageNumbers: number[];
      files: Array<{ buffer: Buffer; originalname: string; mimetype: string; size: number }>;
      classLevel?: string | null;
    },
  ) {
    return this.pyqGrading.submit(userId, await this.studyClassLevelFor(userId, input.classLevel), input);
  }

  getStudyPyqAttempt(userId: string, attemptId: string) {
    return this.pyqGrading.getAttempt(userId, attemptId);
  }

  async latestStudyPyqAttempt(userId: string, paperId: string, requestedClass?: string | null) {
    const classLevel = await this.studyClassLevelFor(userId, requestedClass);
    const attempt = await this.prisma.pyqAttempt.findFirst({
      where: {
        studentId: userId,
        paperId,
        classLevel,
        source: 'paper',
        gradingStatus: 'COMPLETED',
      },
      orderBy: { gradedAt: 'desc' },
      select: { id: true },
    });
    if (!attempt) throw new NotFoundException('No graded attempt for this paper');
    return this.pyqGrading.getAttempt(userId, attempt.id);
  }

  private async studyClassLevelFor(userId: string, requested?: string | null) {
    if (requested === '10' || requested === '12') return requested;
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { gradeLevel: true },
    });
    return this.studyClassLevel(user?.gradeLevel);
  }

  /** Chapters for an individual student's own class. Same source as teacher quick worksheets. */
  async listStudyChapters(userId: string, requestedClass?: string | null) {
    const classLevel = await this.studyClassLevelFor(userId, requestedClass);
    if (!classLevel) return [];
    try {
      const canonical = await this.kbQuickCanonical.fetchCanonicalChaptersForQuickGenerate(
        classLevel,
        'math',
      );
      if (canonical.length) {
        return canonical.map((chapter) => ({
          id: chapter.id,
          chapterNumber: chapter.chapterNumber,
          title: chapter.title,
        }));
      }
      if (!this.kbRepo.isEnabled()) return [];
      const chapters = await this.kbRepo.fetchChaptersForClassSubject(classLevel, 'Mathematics');
      return chapters.map((chapter) => ({
        id: chapter.id,
        chapterNumber: chapter.chapterNumber,
        title: chapter.title,
      }));
    } catch {
      return [];
    }
  }

  /** KB stores class as "12", while the profile stores CLASS_12. */
  private studyClassLevel(gradeLevel: string | null | undefined) {
    const match = gradeLevel?.match(/(\d{1,2})/);
    return match ? String(Number(match[1])) : '';
  }

  /** Teacher 가 보는 담당 학생 리스트 (같은 tenantId 의 STUDENT). */
  async listStudentsForTeacher(teacherUserId: string) {
    const teacher = await this.prisma.user.findUnique({
      where: { id: teacherUserId },
      select: { role: true, tenantId: true },
    });
    if (!teacher || (teacher.role !== UserRole.TEACHER && teacher.role !== UserRole.ADMIN)) {
      throw new ForbiddenException('Teacher role required');
    }
    if (!teacher.tenantId && teacher.role !== UserRole.ADMIN) {
      // tenant 없는 teacher → 비어있음 (solo)
      return [];
    }
    return this.prisma.user.findMany({
      where: {
        role: UserRole.STUDENT,
        deletedAt: null,
        ...(teacher.tenantId ? { tenantId: teacher.tenantId } : {}),
      },
      select: {
        id: true, name: true, email: true, gradeLevel: true, schoolLevel: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  /**
   * 학생 데이터 접근 게이트. 권한 없으면 throw.
   * @returns student User row (만일 통과).
   */
  async assertAccess(requesterId: string, targetStudentId: string) {
    if (requesterId === targetStudentId) {
      return this.prisma.user.findUniqueOrThrow({ where: { id: targetStudentId } });
    }
    const requester = await this.prisma.user.findUnique({
      where: { id: requesterId },
      select: { id: true, role: true, tenantId: true },
    });
    if (!requester) throw new ForbiddenException('Requester not found');

    if (requester.role === UserRole.ADMIN) {
      return this.prisma.user.findUniqueOrThrow({ where: { id: targetStudentId } });
    }
    const target = await this.prisma.user.findUnique({ where: { id: targetStudentId } });
    if (!target) throw new NotFoundException('Student not found');

    if (requester.role === UserRole.TEACHER) {
      if (requester.tenantId && requester.tenantId === target.tenantId) return target;
    }
    if (requester.role === UserRole.PARENT) {
      // PARENT 의 childOfUserId 가 target.id 이어야 함 — 즉 부모.childOfUserId = 자녀.id 매핑.
      const parent = await this.prisma.user.findUnique({
        where: { id: requesterId }, select: { childOfUserId: true },
      });
      if (parent?.childOfUserId === target.id) return target;
    }
    throw new ForbiddenException('Cannot access this student');
  }

  // ---- 학생별 자료 조회 (접근 검증 후) ----

  async getMastery(requesterId: string, studentId: string) {
    await this.assertAccess(requesterId, studentId);
    return this.trajectory.getAllForUser(studentId);
  }

  async getMasteryHistory(requesterId: string, studentId: string, conceptId: string, take = 30) {
    await this.assertAccess(requesterId, studentId);
    return this.trajectory.getHistory(studentId, conceptId, take);
  }

  async getErrorPatterns(requesterId: string, studentId: string) {
    await this.assertAccess(requesterId, studentId);
    return this.errorPattern.getActiveForUser(studentId);
  }

  async getSessions(requesterId: string, studentId: string, take = 30) {
    await this.assertAccess(requesterId, studentId);
    return this.prisma.studySession.findMany({
      where: { userId: studentId },
      orderBy: { startedAt: 'desc' },
      take,
    });
  }

  async getAttempts(requesterId: string, studentId: string, take = 50) {
    await this.assertAccess(requesterId, studentId);
    return this.prisma.attempt.findMany({
      where: { userId: studentId },
      orderBy: { createdAt: 'desc' },
      take,
      include: { problem: { select: { id: true, source: true, difficultyLevel: true } } },
    });
  }

  async getWeeklyReports(requesterId: string, studentId: string) {
    await this.assertAccess(requesterId, studentId);
    return this.prisma.weeklyReport.findMany({
      where: { userId: studentId },
      orderBy: { weekStart: 'desc' },
    });
  }

  async getTeacherOverrides(requesterId: string, studentId: string) {
    await this.assertAccess(requesterId, studentId);
    return this.prisma.teacherOverride.findMany({
      where: { userId: studentId },
      orderBy: { createdAt: 'desc' },
    });
  }
}
