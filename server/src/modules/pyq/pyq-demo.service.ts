import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import type { StudentGradingReport } from '../assignment-grading/grading-summary.builder';
import {
  cachedDemoReport,
  demoCatalogForClass,
  demoSample,
} from './demo/class-10-stream.catalog';
import { PyqRepository } from './pyq.repository';

type PyqGradingStage = 'ocr' | 'extract' | 'mark' | 'report';

type PyqGradingProgress = {
  stage: PyqGradingStage;
  markedCount: number;
  totalCount: number;
  pageCount: number;
  startedAt: string;
};

const STAGE_PAUSE_MS = 3_000;

function wait(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

@Injectable()
export class PyqDemoService {
  private readonly logger = new Logger(PyqDemoService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly pyq: PyqRepository,
  ) {}

  async getDemo(classLevel: string) {
    const catalog = demoCatalogForClass(classLevel);
    if (!catalog) throw new NotFoundException('Sample question is not available for this class');
    const questions = await this.pyq.questionsByIds(classLevel, [catalog.questionId]);
    const question = questions[0];
    if (!question) throw new NotFoundException('Sample question is not available');
    return {
      title: catalog.title,
      questionId: catalog.questionId,
      question,
      samples: catalog.samples,
    };
  }

  async playSample(userId: string, classLevel: string, sampleId: string) {
    const catalog = demoCatalogForClass(classLevel);
    const sample = demoSample(classLevel, sampleId);
    if (!catalog || !sample) throw new NotFoundException('Sample attempt not found');
    const report = cachedDemoReport(sampleId);
    if (!report) throw new NotFoundException('Sample report is not cached yet');

    const startedAt = new Date().toISOString();
    const progress: PyqGradingProgress = {
      stage: 'ocr',
      markedCount: 0,
      totalCount: 1,
      pageCount: 1,
      startedAt,
    };
    const attempt = await this.prisma.pyqAttempt.create({
      data: {
        studentId: userId,
        source: 'demo',
        paperId: null,
        questionIds: [catalog.questionId],
        title: catalog.title,
        mode: 'casual',
        classLevel,
        gradingStatus: 'PROCESSING',
        gradingStage: 'ocr',
        gradingProgress: progress,
      },
    });

    void this.replay(attempt.id, progress.startedAt, report).catch((error) => {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`Demo sample replay failed for ${attempt.id}: ${message}`);
    });

    return { id: attempt.id, title: attempt.title, gradingStatus: attempt.gradingStatus };
  }

  private async replay(attemptId: string, startedAt: string, report: StudentGradingReport) {
    const steps: PyqGradingProgress[] = [
      { stage: 'extract', markedCount: 0, totalCount: 1, pageCount: 1, startedAt },
      { stage: 'mark', markedCount: 1, totalCount: 1, pageCount: 1, startedAt },
      { stage: 'report', markedCount: 1, totalCount: 1, pageCount: 1, startedAt },
    ];
    try {
      for (const progress of steps) {
        await wait(STAGE_PAUSE_MS);
        await this.prisma.pyqAttempt.update({
          where: { id: attemptId },
          data: {
            gradingStatus: 'PROCESSING',
            gradingStage: progress.stage,
            gradingProgress: progress,
          },
        });
      }
      await this.prisma.pyqAttempt.update({
        where: { id: attemptId },
        data: {
          gradingStatus: 'COMPLETED',
          gradingStage: 'report',
          gradingProgress: steps[steps.length - 1],
          gradingError: null,
          gradedAt: new Date(),
          studentReport: report as unknown as Prisma.InputJsonValue,
        },
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`Past-paper demo replay failed for ${attemptId}: ${message}`);
      await this.prisma.pyqAttempt.update({
        where: { id: attemptId },
        data: {
          gradingStatus: 'FAILED',
          gradingStage: null,
          gradingError: message.slice(0, 2000),
        },
      });
    }
  }
}
