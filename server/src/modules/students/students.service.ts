import { BadRequestException, Injectable, ForbiddenException, NotFoundException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { StudentDataAccessGuard } from '../../common/guards/student-data-access.guard';
import { MasteryTrajectoryService } from '../mastery/mastery-trajectory.service';
import { ErrorPatternService } from '../mastery/error-pattern.service';
import { KbQuestionRepository } from '../kb/kb-question.repository';
import { KbQuickCanonicalRepository } from '../kb/kb-quick-canonical.repository';
import { PyqDemoService } from '../pyq/pyq-demo.service';
import { PyqGradingService } from '../pyq/pyq-grading.service';
import { classNinePracticeSubject, practiceQuestionForStudent, parsePracticeCounts } from '../practice/physics-practice';
import { PhysicsPracticeRepository } from '../practice/physics-practice.repository';
import { PyqRepository, pyqStudySubject } from '../pyq/pyq.repository';

/** Student data uses the shared owner / assigned teacher / school principal gate. */
@Injectable()
export class StudentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly trajectory: MasteryTrajectoryService,
    private readonly errorPattern: ErrorPatternService,
    private readonly kbQuickCanonical: KbQuickCanonicalRepository,
    private readonly kbRepo: KbQuestionRepository,
    private readonly pyq: PyqRepository,
    private readonly practice: PhysicsPracticeRepository,
    private readonly pyqGrading: PyqGradingService,
    private readonly pyqDemo: PyqDemoService,
    private readonly studentAccess: StudentDataAccessGuard,
  ) {}

  explainStudyConcept(
    userId: string,
    attemptId: string,
    input: {
      questionNumber: string;
      concept: string;
      messages?: Array<{ role: 'user' | 'assistant'; text: string }>;
    },
  ) {
    return this.pyqGrading.explainStudyConcept(userId, attemptId, input);
  }

  askStudyDoubt(
    userId: string,
    attemptId: string,
    input: {
      questionNumber: string;
      messages: Array<{ role: 'user' | 'assistant'; text: string }>;
    },
  ) {
    return this.pyqGrading.askStudyDoubt(userId, attemptId, input);
  }

  async listStudyPyqs(userId: string, requestedClass?: string | null, requestedSubject?: string | null) {
    const classLevel = await this.studyClassLevelFor(userId, requestedClass);
    const subject = this.studySubjectFor(classLevel, requestedSubject);
    const papers = await this.pyq.listPapers(classLevel, subject);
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

  async getStudyPyq(userId: string, paperId: string, requestedClass?: string | null, requestedSubject?: string | null) {
    const classLevel = await this.studyClassLevelFor(userId, requestedClass);
    const paper = await this.pyq.getPaper(classLevel, paperId, this.studySubjectFor(classLevel, requestedSubject));
    if (!paper) throw new NotFoundException('Past paper not found');
    return paper;
  }

  async listStudyPyqChapters(userId: string, requestedClass?: string | null, requestedSubject?: string | null) {
    const classLevel = await this.studyClassLevelFor(userId, requestedClass);
    return this.pyq.listChapters(classLevel, this.studySubjectFor(classLevel, requestedSubject));
  }

  async listStudyPyqChapterQuestions(
    userId: string,
    chapterId: string,
    requestedClass?: string | null,
    requestedSubject?: string | null,
  ) {
    const classLevel = await this.studyClassLevelFor(userId, requestedClass);
    return this.pyq.questionsForChapter(classLevel, chapterId, this.studySubjectFor(classLevel, requestedSubject));
  }

  async listStudyPyqQuestions(userId: string, ids: string[], requestedClass?: string | null, requestedSubject?: string | null) {
    const classLevel = await this.studyClassLevelFor(userId, requestedClass);
    return this.pyq.questionsByIds(classLevel, ids, this.studySubjectFor(classLevel, requestedSubject));
  }

  async saveStudyPyqSolution(
    userId: string,
    questionId: string,
    input: { solution: string; finalAnswer: string; keyIdea?: string | null; classLevel?: string | null; subject?: string | null },
  ) {
    if (!input.solution.trim() && !input.finalAnswer.trim()) {
      throw new BadRequestException('Write the working or the final answer before saving');
    }
    const classLevel = await this.studyClassLevelFor(userId, input.classLevel);
    const saved = await this.pyq.saveEditedSolution(
      classLevel,
      questionId,
      input,
      this.studySubjectFor(classLevel, input.subject),
    );
    if (!saved) throw new NotFoundException('Past paper question not found');
    return saved.solution;
  }

  async listPhysicsPracticeChapters(userId: string, subject?: string | null) {
    await this.assertClassNineStudent(userId);
    return this.practice.listChapters(classNinePracticeSubject(subject));
  }

  async getPhysicsPracticeChapter(userId: string, chapterCode: string) {
    await this.assertClassNineStudent(userId);
    return this.practice.chapterDetail(chapterCode);
  }

  async createPhysicsPracticePaper(userId: string, chapterCode: string, counts: unknown) {
    await this.assertClassNineStudent(userId);
    const parsed = parsePracticeCounts(counts);
    if (!parsed) throw new BadRequestException('Choose how many of each question type');
    const paper = await this.practice.createPaper(chapterCode, parsed);
    const saved = await this.prisma.practicePaper.create({
      data: {
        studentId: userId,
        chapterCode: paper.chapterCode,
        title: paper.title,
        questionIds: paper.questionIds,
        elapsedMs: 0,
        questionElapsed: {},
        activeQuestionId: paper.questionIds[0] ?? null,
      },
    });
    return {
      id: saved.id,
      chapterCode: paper.chapterCode,
      title: paper.title,
      questionIds: paper.questionIds,
      questions: paper.questions.map(practiceQuestionForStudent),
    };
  }

  async listPhysicsPracticePapers(userId: string) {
    await this.assertClassNineStudent(userId);
    const papers = await this.prisma.practicePaper.findMany({
      where: { studentId: userId },
      orderBy: { createdAt: 'desc' },
    });
    return papers.map((paper) => this.toPracticePaperRecord(paper));
  }

  async getPhysicsPracticePaper(userId: string, paperId: string) {
    const paper = await this.ownedPracticePaper(userId, paperId);
    return this.toPracticePaperRecord(paper);
  }

  async savePhysicsPracticeTime(
    userId: string,
    paperId: string,
    body: { elapsedMs?: unknown; questionElapsed?: unknown; activeQuestionId?: unknown },
  ) {
    const paper = await this.ownedPracticePaper(userId, paperId);
    const questionIds = practiceQuestionIdList(paper.questionIds);
    const elapsedMs = clampPracticeMs(body.elapsedMs);
    const questionElapsed = parsePracticeQuestionElapsed(body.questionElapsed, questionIds);
    const activeQuestionId = typeof body.activeQuestionId === 'string' ? body.activeQuestionId : '';
    if (elapsedMs == null || !questionElapsed || !questionIds.includes(activeQuestionId)) {
      throw new BadRequestException('Practice time could not be saved');
    }
    const saved = await this.prisma.practicePaper.update({
      where: { id: paper.id },
      data: { elapsedMs, questionElapsed, activeQuestionId },
    });
    return this.toPracticePaperRecord(saved);
  }

  async resetPhysicsPracticePaper(userId: string, paperId: string) {
    const paper = await this.ownedPracticePaper(userId, paperId);
    const questionIds = practiceQuestionIdList(paper.questionIds);
    const saved = await this.prisma.practicePaper.update({
      where: { id: paper.id },
      data: {
        elapsedMs: 0,
        questionElapsed: {},
        activeQuestionId: questionIds[0] ?? null,
      },
    });
    return this.toPracticePaperRecord(saved);
  }

  async listPhysicsPracticeQuestions(userId: string, ids: string[]) {
    await this.assertClassNineStudent(userId);
    const paper = await this.practice.questionsByIds(ids);
    return {
      ...paper,
      questions: paper.questions.map(practiceQuestionForStudent),
    };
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
      subject?: string | null;
    },
  ) {
    if (input.source === 'practice') {
      await this.assertClassNineStudent(userId);
      return this.pyqGrading.submit(userId, '9', {
        ...input,
        source: 'practice',
      });
    }
    const classLevel = await this.studyClassLevelFor(userId, input.classLevel);
    return this.pyqGrading.submit(userId, classLevel, {
      ...input,
      subject: this.studySubjectFor(classLevel, input.subject),
    });
  }

  getStudyPyqAttempt(userId: string, attemptId: string) {
    return this.pyqGrading.getAttempt(userId, attemptId);
  }

  async getStudyPyqDemo(userId: string, requestedClass?: string | null) {
    return this.pyqDemo.getDemo(await this.studyClassLevelFor(userId, requestedClass));
  }

  async playStudyPyqDemoSample(userId: string, sampleId: string, requestedClass?: string | null) {
    return this.pyqDemo.playSample(
      userId,
      await this.studyClassLevelFor(userId, requestedClass),
      sampleId,
    );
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

  private async ownedPracticePaper(userId: string, paperId: string) {
    await this.assertClassNineStudent(userId);
    if (!isPracticePaperId(paperId)) throw new NotFoundException('Practice paper not found');
    const paper = await this.prisma.practicePaper.findFirst({
      where: { id: paperId, studentId: userId },
    });
    if (!paper) throw new NotFoundException('Practice paper not found');
    return paper;
  }

  private toPracticePaperRecord(paper: {
    id: string;
    chapterCode: string;
    title: string;
    questionIds: unknown;
    elapsedMs: number;
    questionElapsed: unknown;
    activeQuestionId: string | null;
    createdAt: Date;
  }) {
    const questionIds = practiceQuestionIdList(paper.questionIds);
    const activeQuestionId = paper.activeQuestionId && questionIds.includes(paper.activeQuestionId)
      ? paper.activeQuestionId
      : questionIds[0] ?? null;
    return {
      id: paper.id,
      chapterCode: paper.chapterCode,
      title: paper.title,
      questionIds,
      elapsedMs: paper.elapsedMs > 0 ? paper.elapsedMs : 0,
      questionElapsed: readPracticeQuestionElapsed(paper.questionElapsed, questionIds),
      activeQuestionId,
      createdAt: paper.createdAt.toISOString(),
    };
  }

  private async assertClassNineStudent(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { role: true, gradeLevel: true },
    });
    if (!user || user.role !== UserRole.STUDENT || this.studyClassLevel(user.gradeLevel) !== '9') {
      throw new ForbiddenException('Class 9 physics practice is only for Class 9 students');
    }
  }

  /** Physics papers are Class 12 only. Every other class stays on maths. */
  private studySubjectFor(classLevel: string, requested?: string | null) {
    return classLevel === '12' ? pyqStudySubject(requested) : 'maths';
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
    return this.prisma.user.findMany({
      where: {
        role: UserRole.STUDENT,
        deletedAt: null,
        ...(teacher.role === UserRole.ADMIN ? {} : {
          enrollments: { some: {
            status: 'ACTIVE', archivedAt: null,
            classRoom: { teacherId: teacherUserId, archivedAt: null },
          } },
        }),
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
    await this.studentAccess.assertAccess(requesterId, targetStudentId);
    return this.prisma.user.findUniqueOrThrow({ where: { id: targetStudentId } });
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

const MAX_PRACTICE_MS = 24 * 60 * 60 * 1000;

function isPracticePaperId(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function practiceQuestionIdList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((id): id is string => typeof id === 'string' && id.length > 0);
}

function clampPracticeMs(value: unknown): number | null {
  const ms = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(ms) || ms < 0) return null;
  return Math.min(Math.round(ms), MAX_PRACTICE_MS);
}

function parsePracticeQuestionElapsed(value: unknown, questionIds: string[]): Record<string, number> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const allowed = new Set(questionIds);
  const out: Record<string, number> = {};
  for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
    if (!allowed.has(key)) continue;
    const ms = clampPracticeMs(raw);
    if (ms == null) return null;
    out[key] = ms;
  }
  return out;
}

function readPracticeQuestionElapsed(value: unknown, questionIds: string[]): Record<string, number> {
  const parsed = parsePracticeQuestionElapsed(value, questionIds) ?? {};
  const out: Record<string, number> = {};
  for (const id of questionIds) out[id] = parsed[id] ?? 0;
  return out;
}
