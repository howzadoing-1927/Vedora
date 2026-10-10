import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { StorageService } from '../../infrastructure/storage/storage.service';
import { CorrectorService } from '../assignment-grading/corrector.service';
import { buildGradingSummary, type PerQuestionMarking } from '../assignment-grading/grading-summary.builder';
import { buildPyqGradingSetup } from './pyq-grading-setup';
import { PyqRepository } from './pyq.repository';

type UploadedPage = {
  buffer: Buffer;
  originalname: string;
  mimetype: string;
  size: number;
};

const IMAGE_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.webp', '.heic', '.heif'];

type PyqGradingStage = 'ocr' | 'extract' | 'mark' | 'report';

type PyqGradingProgress = {
  stage: PyqGradingStage;
  markedCount: number;
  totalCount: number;
  pageCount: number;
  startedAt: string;
};

function stageFromNode(node?: string): PyqGradingStage | null {
  if (node === 'ocr_answer_sheet') return 'ocr';
  if (node === 'extract_answers' || node === 'map_answers') return 'extract';
  if (node === 'mark_answers') return 'mark';
  return null;
}

@Injectable()
export class PyqGradingService {
  private readonly logger = new Logger(PyqGradingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly corrector: CorrectorService,
    private readonly pyq: PyqRepository,
  ) {}

  async submit(
    userId: string,
    classLevel: string,
    input: {
      source: string;
      paperId?: string | null;
      questionIds: string[];
      mode: string;
      pageNumbers: number[];
      files: UploadedPage[];
    },
  ) {
    if (!classLevel) throw new BadRequestException('Set your class before submitting a past paper');
    const source = input.source === 'custom' ? 'custom' : input.source === 'paper' ? 'paper' : '';
    if (!source) throw new BadRequestException('Choose a past paper or a custom paper');
    const files = input.files ?? [];
    if (!files.length) throw new BadRequestException('Answer sheet upload is required');

    const loaded = await this.pyq.questionsForGrading(
      classLevel,
      source,
      input.paperId ?? null,
      input.questionIds,
    );
    if (!loaded) throw new NotFoundException('Past paper not found');

    const student = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, name: true },
    });
    if (!student) throw new NotFoundException('Student not found');

    const savedFiles: Array<{
      fileName: string;
      mimeType: string;
      blobKey: string;
      sizeBytes: number;
      pageNumber: number;
    }> = [];
    for (const [index, file] of files.entries()) {
      const extension = `.${(file.originalname.split('.').pop() ?? '').toLowerCase()}`;
      const isPdf = file.mimetype === 'application/pdf' || extension === '.pdf';
      const isImage =
        /^image\/(png|jpe?g|webp|heic|heif)$/i.test(file.mimetype || '')
        || IMAGE_EXTENSIONS.includes(extension);
      if (!isPdf && !isImage) throw new BadRequestException('Only PDF or image submissions are allowed');
      const safeName = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_') || (isPdf ? 'answers.pdf' : 'page.jpg');
      const blobKey = `pyq-attempts/${userId}/${Date.now()}-${index}-${safeName}`;
      const saved = await this.storage.save(file.buffer, blobKey, {
        contentType: file.mimetype
          || (isPdf ? 'application/pdf' : extension === '.png' ? 'image/png' : extension === '.webp' ? 'image/webp' : 'image/jpeg'),
      });
      savedFiles.push({
        fileName: safeName,
        mimeType: file.mimetype || (isPdf ? 'application/pdf' : 'image/jpeg'),
        blobKey: saved.key,
        sizeBytes: saved.sizeBytes,
        pageNumber: input.pageNumbers[index] ?? index + 1,
      });
    }

    const attempt = await this.prisma.pyqAttempt.create({
      data: {
        studentId: userId,
        source,
        paperId: source === 'paper' ? input.paperId ?? null : null,
        questionIds: input.questionIds,
        title: loaded.title,
        mode: input.mode === 'exam' ? 'exam' : 'casual',
        classLevel,
        gradingStatus: 'QUEUED',
        gradingStage: 'Queued',
        gradingProgress: {
          stage: 'ocr',
          markedCount: 0,
          totalCount: loaded.questions.length,
          pageCount: savedFiles.length,
          startedAt: new Date().toISOString(),
        },
        files: { create: savedFiles },
      },
    });

    void this.grade(attempt.id, student.name ?? 'Student').catch((error) => {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`Past-paper grading failed to start for ${attempt.id}: ${message}`);
    });

    return { id: attempt.id, title: attempt.title, gradingStatus: attempt.gradingStatus };
  }

  async getAttempt(userId: string, attemptId: string) {
    const attempt = await this.prisma.pyqAttempt.findFirst({
      where: { id: attemptId, studentId: userId },
      select: {
        id: true,
        title: true,
        gradingStatus: true,
        gradingStage: true,
        gradingProgress: true,
        gradingError: true,
        studentReport: true,
      },
    });
    if (!attempt) throw new NotFoundException('Past-paper attempt not found');
    return {
      id: attempt.id,
      title: attempt.title,
      gradingStatus: attempt.gradingStatus,
      stage: attempt.gradingStage,
      progress: attempt.gradingProgress,
      gradingError: attempt.gradingError,
      report: attempt.studentReport,
    };
  }

  private async grade(attemptId: string, studentName: string) {
    const attempt = await this.prisma.pyqAttempt.findUnique({
      where: { id: attemptId },
      include: { files: { orderBy: { pageNumber: 'asc' } } },
    });
    if (!attempt) return;

    const startedAt = new Date().toISOString();
    const pageCount = attempt.files.length;
    let progress: PyqGradingProgress = {
      stage: 'ocr',
      markedCount: 0,
      totalCount: 0,
      pageCount,
      startedAt,
    };
    await this.prisma.pyqAttempt.update({
      where: { id: attempt.id },
      data: {
        gradingStatus: 'PROCESSING',
        gradingStage: 'ocr',
        gradingProgress: progress,
        gradingError: null,
      },
    });

    try {
      const files = [];
      for (const file of attempt.files) {
        const stored = await this.storage.read(file.blobKey);
        files.push({
          filename: file.fileName,
          buffer: stored.buffer,
          mimeType: file.mimeType || stored.contentType || 'application/octet-stream',
        });
      }
      if (!files.length) throw new Error('No answer sheet files on this attempt');

      const questionIds = Array.isArray(attempt.questionIds)
        ? attempt.questionIds.filter((id): id is string => typeof id === 'string')
        : [];
      const loaded = await this.pyq.questionsForGrading(
        attempt.classLevel,
        attempt.source === 'custom' ? 'custom' : 'paper',
        attempt.paperId,
        questionIds,
      );
      if (!loaded) throw new Error('Past paper questions are no longer available');

      const classLevel = Number(attempt.classLevel);
      const setup = buildPyqGradingSetup(loaded.questions, {
        classLevel: Number.isFinite(classLevel) ? classLevel : 12,
        renumber: attempt.source === 'custom',
      });
      for (const question of setup.questions) {
        const urls = question.referenceImageUrls ?? [];
        if (!urls.length) continue;
        question.referenceImages = await loadDiagrams(urls);
      }

      progress = { ...progress, totalCount: setup.questions.length };
      let lastWrite = 0;
      const persistProgress = async (next: PyqGradingProgress, force = false) => {
        progress = next;
        const now = Date.now();
        if (!force && now - lastWrite < 800) return;
        lastWrite = now;
        await this.prisma.pyqAttempt.update({
          where: { id: attempt.id },
          data: { gradingStage: next.stage, gradingProgress: next },
        });
      };
      await persistProgress(progress, true);

      const result = await this.markWithRetry(
        {
          setup,
          candidateId: attempt.studentId,
          candidateName: studentName,
          files,
        },
        {
          onEvent: async (event) => {
            if (event.type === 'item_result') {
              const markedCount = progress.totalCount
                ? Math.min(progress.markedCount + 1, progress.totalCount)
                : progress.markedCount + 1;
              await persistProgress({ ...progress, stage: 'mark', markedCount }, true);
              return;
            }
            const stage = stageFromNode(event.node);
            if (!stage || stage === progress.stage) return;
            await persistProgress({
              ...progress,
              stage,
              markedCount: stage === 'mark' ? progress.markedCount : 0,
            });
          },
        },
      );

      await persistProgress({ ...progress, stage: 'report' }, true);

      const solutionByNumber = new Map(
        setup.questions.map((question) => [question.questionNumber, question.solution ?? null]),
      );
      const promptByNumber = new Map(
        setup.questions.map((question) => [question.questionNumber, question.question]),
      );
      const diagramsByNumber = new Map(
        setup.questions.map((question) => [question.questionNumber, question.referenceImageUrls ?? []]),
      );
      const perQuestion: PerQuestionMarking[] = result.items.map((item) => {
        const modelSolution = solutionByNumber.get(item.questionNumber) ?? null;
        const diagramImageUrls = diagramsByNumber.get(item.questionNumber) ?? [];
        return {
          questionNumber: item.questionNumber,
          awardedMarks: item.marking.awardedMarks,
          maxMarks: item.marking.totalMarks,
          prompt: promptByNumber.get(item.questionNumber) ?? item.question,
          ...(diagramImageUrls.length ? { diagramImageUrls } : {}),
          studentWork: item.extracted.studentWork,
          extractedAnswer: item.extracted.studentAnswer,
          markingRationale: item.marking.markingRationale,
          overallFeedback: item.marking.overallFeedback,
          strengths: item.marking.strengths,
          conceptualWeaknesses: (item.marking.conceptualWeaknesses ?? []).map((weakness) => ({
            area: weakness.area,
            description: weakness.description,
            severity: weakness.severity === 'minor' || weakness.severity === 'major' ? weakness.severity : 'moderate',
            ...(weakness.evidence ? { evidence: weakness.evidence } : {}),
            ...(weakness.remediation ? { remediation: weakness.remediation } : {}),
          })),
          improvementFocus: item.marking.improvementFocus,
          modelSolution,
          confidence: item.extracted.extractionConfidence ?? null,
          needsReview: (item.extracted.extractionConfidence ?? 1) < 0.65,
          stepResults: item.marking.stepResults ?? [],
          satisfiedSteps: item.marking.satisfiedSteps ?? [],
          missingSteps: item.marking.missingSteps ?? [],
        };
      });
      const missingSolutions = perQuestion.filter((item) => !item.modelSolution?.steps?.length);
      const { studentReport } = buildGradingSummary({
        studentName,
        assignmentTitle: attempt.title,
        submittedAt: attempt.submittedAt,
        autoRelease: true,
        items: perQuestion,
        hasAnswerKey: perQuestion.some((item) => item.modelSolution),
        solutionsIncomplete: missingSolutions.length > 0,
      });

      await this.prisma.pyqAttempt.update({
        where: { id: attempt.id },
        data: {
          gradingStatus: 'COMPLETED',
          gradingStage: 'report',
          gradingProgress: { ...progress, stage: 'report' },
          gradingError: null,
          gradedAt: new Date(),
          studentReport: studentReport as unknown as Prisma.InputJsonValue,
        },
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`Past-paper grading failed for ${attempt.id}: ${message}`);
      await this.prisma.pyqAttempt.update({
        where: { id: attempt.id },
        data: {
          gradingStatus: 'FAILED',
          gradingStage: null,
          gradingError: message.slice(0, 2000),
        },
      });
    }
  }

  private async markWithRetry(
    input: Parameters<CorrectorService['markCandidate']>[0],
    options: Parameters<CorrectorService['markCandidate']>[1],
  ) {
    const maxAttempts = 3;
    let lastError: unknown;
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        return await this.corrector.markCandidate(input, options);
      } catch (error) {
        lastError = error;
        const message = error instanceof Error ? error.message : String(error);
        if (!isTransient(message) || attempt >= maxAttempts) throw error;
        const delayMs = /rate limit|429|fetch failed|timed out|timeout/i.test(message) ? 90_000 : 5_000;
        this.logger.warn(
          `Past-paper marking retry ${attempt}/${maxAttempts} in ${delayMs}ms: ${message}`,
        );
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }
    throw lastError;
  }
}

function isTransient(message: string) {
  return /fetch failed|econnreset|timed out|timeout|503|504|429|rate limit|too many requests/i.test(message);
}

async function loadDiagrams(urls: string[]) {
  const images: Array<{ mimeType: string; dataBase64: string }> = [];
  for (const url of urls.slice(0, 3)) {
    try {
      const response = await fetch(url);
      if (!response.ok) continue;
      const bytes = Buffer.from(await response.arrayBuffer());
      if (!bytes.length || bytes.length > 4_000_000) continue;
      const mime = (response.headers.get('content-type') || 'image/png').split(';')[0].trim();
      images.push({ mimeType: mime || 'image/png', dataBase64: bytes.toString('base64') });
    } catch {
      continue;
    }
  }
  return images;
}
