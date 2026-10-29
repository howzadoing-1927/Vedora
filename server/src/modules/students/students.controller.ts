import { Body, Controller, Get, Param, Patch, Post, Query, UploadedFiles, UseGuards, UseInterceptors } from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { AdminGuard } from '../../common/guards/admin.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { StudentsService } from './students.service';
import { AdaptiveNextProblemService } from '../recommendations/services/adaptive-next-problem.service';

/**
 * 명세서 §5 — `/api/students/:studentId/...` path 표준.
 *
 *   권한: 자기 자신 / TEACHER (같은 tenant) / PARENT (childOfUserId) / ADMIN.
 *   StudentsService.assertAccess 가 모든 호출에서 검증.
 */
@UseGuards(JwtAuthGuard)
@Controller('students')
export class StudentsController {
  constructor(
    private readonly service: StudentsService,
    private readonly adaptive: AdaptiveNextProblemService,
  ) {}

  /** Chapters for the signed-in student's class. Used by the individual study area. */
  @Get('study/chapters')
  studyChapters(@CurrentUser('id') userId: string, @Query('class') classLevel?: string) {
    return this.service.listStudyChapters(userId, classLevel);
  }

  @Get('study/practice/chapters')
  physicsPracticeChapters(@CurrentUser('id') userId: string, @Query('subject') subject?: string) {
    return this.service.listPhysicsPracticeChapters(userId, subject);
  }

  @Get('study/practice/chapters/:chapterCode')
  physicsPracticeChapter(@CurrentUser('id') userId: string, @Param('chapterCode') chapterCode: string) {
    return this.service.getPhysicsPracticeChapter(userId, chapterCode);
  }

  @Post('study/practice/papers')
  physicsPracticePaper(
    @CurrentUser('id') userId: string,
    @Body() body: { chapterCode?: string; counts?: unknown },
  ) {
    return this.service.createPhysicsPracticePaper(userId, body.chapterCode ?? '', body.counts);
  }

  @Get('study/practice/papers')
  physicsPracticePapers(@CurrentUser('id') userId: string) {
    return this.service.listPhysicsPracticePapers(userId);
  }

  @Get('study/practice/papers/:paperId')
  physicsPracticePaperRecord(@CurrentUser('id') userId: string, @Param('paperId') paperId: string) {
    return this.service.getPhysicsPracticePaper(userId, paperId);
  }

  @Patch('study/practice/papers/:paperId')
  savePhysicsPracticeTime(
    @CurrentUser('id') userId: string,
    @Param('paperId') paperId: string,
    @Body() body: { elapsedMs?: unknown; questionElapsed?: unknown; activeQuestionId?: unknown },
  ) {
    return this.service.savePhysicsPracticeTime(userId, paperId, body);
  }

  @Post('study/practice/papers/:paperId/reset')
  resetPhysicsPracticePaper(@CurrentUser('id') userId: string, @Param('paperId') paperId: string) {
    return this.service.resetPhysicsPracticePaper(userId, paperId);
  }

  @Post('study/practice/questions')
  physicsPracticeQuestions(@CurrentUser('id') userId: string, @Body() body: { ids?: string[] }) {
    return this.service.listPhysicsPracticeQuestions(userId, body.ids ?? []);
  }

  @Get('study/pyqs')
  studyPyqs(
    @CurrentUser('id') userId: string,
    @Query('class') classLevel?: string,
    @Query('subject') subject?: string,
  ) {
    return this.service.listStudyPyqs(userId, classLevel, subject);
  }

  @Get('study/pyqs/chapters')
  studyPyqChapters(
    @CurrentUser('id') userId: string,
    @Query('class') classLevel?: string,
    @Query('subject') subject?: string,
  ) {
    return this.service.listStudyPyqChapters(userId, classLevel, subject);
  }

  @Get('study/pyqs/chapters/:chapterId/questions')
  studyPyqChapterQuestions(
    @CurrentUser('id') userId: string,
    @Param('chapterId') chapterId: string,
    @Query('class') classLevel?: string,
    @Query('subject') subject?: string,
  ) {
    return this.service.listStudyPyqChapterQuestions(userId, chapterId, classLevel, subject);
  }

  @Post('study/pyqs/questions')
  studyPyqQuestions(
    @CurrentUser('id') userId: string,
    @Body() body: { ids?: string[]; class?: string; subject?: string },
  ) {
    return this.service.listStudyPyqQuestions(userId, body.ids ?? [], body.class, body.subject);
  }

  @Patch('study/pyqs/questions/:questionId/solution')
  @UseGuards(AdminGuard)
  saveStudyPyqSolution(
    @CurrentUser('id') userId: string,
    @Param('questionId') questionId: string,
    @Body() body: { solution?: string; finalAnswer?: string; keyIdea?: string | null; class?: string; subject?: string },
  ) {
    return this.service.saveStudyPyqSolution(userId, questionId, {
      solution: body.solution ?? '',
      finalAnswer: body.finalAnswer ?? '',
      keyIdea: body.keyIdea,
      classLevel: body.class,
      subject: body.subject,
    });
  }

  @Post('study/pyqs/attempts')
  @UseInterceptors(FilesInterceptor('files', 20, { storage: memoryStorage(), limits: { fileSize: 16 * 1024 * 1024 } }))
  submitStudyPyqAttempt(
    @CurrentUser('id') userId: string,
    @UploadedFiles() files?: Express.Multer.File[],
    @Body('source') source?: string,
    @Body('paperId') paperId?: string,
    @Body('questionIds') questionIdsRaw?: string,
    @Body('mode') mode?: string,
    @Body('pageNumbers') pageNumbersRaw?: string,
    @Body('classLevel') classLevel?: string,
    @Body('subject') subject?: string,
  ) {
    return this.service.submitStudyPyqAttempt(userId, {
      source: source ?? '',
      paperId,
      questionIds: parseJsonStringArray(questionIdsRaw),
      mode: mode ?? 'casual',
      pageNumbers: parseJsonNumbers(pageNumbersRaw),
      files: files ?? [],
      classLevel,
      subject,
    });
  }

  @Get('study/pyqs/attempts/:attemptId')
  studyPyqAttempt(@CurrentUser('id') userId: string, @Param('attemptId') attemptId: string) {
    return this.service.getStudyPyqAttempt(userId, attemptId);
  }

  @Get('study/pyqs/demo')
  studyPyqDemo(@CurrentUser('id') userId: string, @Query('class') classLevel?: string) {
    return this.service.getStudyPyqDemo(userId, classLevel);
  }

  @Post('study/pyqs/demo/samples/:sampleId/play')
  playStudyPyqDemoSample(
    @CurrentUser('id') userId: string,
    @Param('sampleId') sampleId: string,
    @Query('class') classLevel?: string,
    @Body() body?: { classLevel?: string; class?: string },
  ) {
    return this.service.playStudyPyqDemoSample(
      userId,
      sampleId,
      body?.classLevel ?? body?.class ?? classLevel,
    );
  }

  @Post('study/pyqs/attempts/:attemptId/concept-explain')
  explainStudyConcept(
    @CurrentUser('id') userId: string,
    @Param('attemptId') attemptId: string,
    @Body() body: {
      questionNumber?: string;
      concept?: string;
      messages?: Array<{ role: 'user' | 'assistant'; text: string }>;
    },
  ) {
    return this.service.explainStudyConcept(userId, attemptId, {
      questionNumber: body.questionNumber ?? '',
      concept: body.concept ?? '',
      messages: body.messages,
    });
  }

  @Post('study/pyqs/attempts/:attemptId/question-doubt')
  askStudyDoubt(
    @CurrentUser('id') userId: string,
    @Param('attemptId') attemptId: string,
    @Body() body: {
      questionNumber?: string;
      messages?: Array<{ role: 'user' | 'assistant'; text: string }>;
    },
  ) {
    return this.service.askStudyDoubt(userId, attemptId, {
      questionNumber: body.questionNumber ?? '',
      messages: body.messages ?? [],
    });
  }

  @Get('study/pyqs/:paperId/latest-attempt')
  latestStudyPyqAttempt(
    @CurrentUser('id') userId: string,
    @Param('paperId') paperId: string,
    @Query('class') classLevel?: string,
  ) {
    return this.service.latestStudyPyqAttempt(userId, paperId, classLevel);
  }

  @Get('study/pyqs/:paperId')
  studyPyq(
    @CurrentUser('id') userId: string,
    @Param('paperId') paperId: string,
    @Query('class') classLevel?: string,
    @Query('subject') subject?: string,
  ) {
    return this.service.getStudyPyq(userId, paperId, classLevel, subject);
  }

  /** 명세서 §5 — GET /api/students/:studentId/next-problem. 본인만 호출 가능 (다음 문제 추천). */
  @Get(':studentId/next-problem')
  async nextProblem(
    @CurrentUser('id') userId: string,
    @Param('studentId') sid: string,
    @Query('sessionId') sessionId?: string,
  ) {
    await this.service.assertAccess(userId, sid);
    return this.adaptive.getNext(sid, { sessionId });
  }

  /** 명세서 §6 강사 UI — 담당 학생 리스트. */
  @Get('teacher/list')
  listForTeacher(@CurrentUser('id') userId: string) {
    return this.service.listStudentsForTeacher(userId);
  }

  // ---- 명세서 §5 — /api/students/:studentId/... ----

  /** GET /api/students/:studentId/mastery */
  @Get(':studentId/mastery')
  mastery(@CurrentUser('id') userId: string, @Param('studentId') sid: string) {
    return this.service.getMastery(userId, sid);
  }

  /** GET /api/students/:studentId/mastery/:conceptId/history */
  @Get(':studentId/mastery/:conceptId/history')
  masteryHistory(
    @CurrentUser('id') userId: string,
    @Param('studentId') sid: string,
    @Param('conceptId') cid: string,
    @Query('take') take?: string,
  ) {
    return this.service.getMasteryHistory(userId, sid, cid, take ? parseInt(take, 10) : 30);
  }

  /** GET /api/students/:studentId/error-patterns */
  @Get(':studentId/error-patterns')
  errorPatterns(@CurrentUser('id') userId: string, @Param('studentId') sid: string) {
    return this.service.getErrorPatterns(userId, sid);
  }

  /** GET /api/students/:studentId/error-patterns/active */
  @Get(':studentId/error-patterns/active')
  errorPatternsActive(@CurrentUser('id') userId: string, @Param('studentId') sid: string) {
    return this.service.getErrorPatterns(userId, sid);
  }

  /** GET /api/students/:studentId/sessions */
  @Get(':studentId/sessions')
  sessions(@CurrentUser('id') userId: string, @Param('studentId') sid: string, @Query('take') take?: string) {
    return this.service.getSessions(userId, sid, take ? parseInt(take, 10) : 30);
  }

  /** GET /api/students/:studentId/attempts */
  @Get(':studentId/attempts')
  attempts(@CurrentUser('id') userId: string, @Param('studentId') sid: string, @Query('take') take?: string) {
    return this.service.getAttempts(userId, sid, take ? parseInt(take, 10) : 50);
  }

  /** GET /api/students/:studentId/weekly-reports */
  @Get(':studentId/weekly-reports')
  weeklyReports(@CurrentUser('id') userId: string, @Param('studentId') sid: string) {
    return this.service.getWeeklyReports(userId, sid);
  }

  /** GET /api/students/:studentId/teacher-overrides */
  @Get(':studentId/teacher-overrides')
  teacherOverrides(@CurrentUser('id') userId: string, @Param('studentId') sid: string) {
    return this.service.getTeacherOverrides(userId, sid);
  }
}

function parseJsonStringArray(raw?: string): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

function parseJsonNumbers(raw?: string): number[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.map((item) => Number(item)).filter((item) => Number.isFinite(item))
      : [];
  } catch {
    return [];
  }
}
