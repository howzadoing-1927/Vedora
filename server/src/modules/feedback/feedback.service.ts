import { Injectable, BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { FeedbackRaterType, FeedbackTargetType, Prisma } from '@prisma/client';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { StudentDataAccessGuard } from '../../common/guards/student-data-access.guard';
import { visibleProblemWhere } from '../../common/utils/problem-visibility';

/**
 * FeedbackService — 명세서 §3 Feedback / §5 POST /feedback.
 *   학생 / 강사 / 학부모 / 관리자 4종 raterType. 같은 1~5점이라도 의미 다름.
 *   AI 산출물(insight / weeklyReport / next-problem / explanation) 에 대한 평가.
 */
@Injectable()
export class FeedbackService {
  constructor(private readonly prisma: PrismaService, private readonly studentAccess: StudentDataAccessGuard) {}

  async create(input: {
    raterId: string;
    raterType: FeedbackRaterType;
    targetType: FeedbackTargetType;
    targetId: string;
    aiInsightRating: number;     // 1~5
    comment?: string;
  }) {
    await this.authorizedFilter(input.raterId, input.targetType, input.targetId);
    const rater = await this.prisma.user.findUnique({
      where: { id: input.raterId }, select: { role: true, deletedAt: true, emailVerifiedAt: true },
    });
    if (!rater || rater.deletedAt || rater.role !== input.raterType ||
      (input.raterType === 'ADMIN' && !rater.emailVerifiedAt)) {
      throw new ForbiddenException('Feedback role does not match your account');
    }
    return this.prisma.feedback.create({
      data: {
        raterId: input.raterId,
        raterType: input.raterType,
        targetType: input.targetType,
        targetId: input.targetId,
        aiInsightRating: Math.max(1, Math.min(5, Math.round(input.aiInsightRating))),
        comment: input.comment ?? null,
      },
    });
  }

  /** 특정 AI 산출물에 대한 모든 피드백 (관리자/품질 분석용). */
  async listForTarget(requesterId: string, targetType: FeedbackTargetType, targetId: string) {
    const scope = await this.authorizedFilter(requesterId, targetType, targetId);
    return this.prisma.feedback.findMany({
      where: { targetType, targetId, ...scope },
      orderBy: { createdAt: 'desc' },
    });
  }

  /** raterType 별 평균 점수 (대시보드 카드용). */
  async averageByRater(requesterId: string, targetType: FeedbackTargetType, targetId: string) {
    const scope = await this.authorizedFilter(requesterId, targetType, targetId);
    const rows = await this.prisma.feedback.findMany({
      where: { targetType, targetId, ...scope },
      select: { raterType: true, aiInsightRating: true },
    });
    const buckets = new Map<FeedbackRaterType, number[]>();
    for (const r of rows) {
      const arr = buckets.get(r.raterType) ?? [];
      arr.push(r.aiInsightRating);
      buckets.set(r.raterType, arr);
    }
    const result: Record<string, { avg: number; count: number }> = {};
    for (const [k, vs] of buckets.entries()) {
      result[k] = { avg: Math.round((vs.reduce((s, x) => s + x, 0) / vs.length) * 10) / 10, count: vs.length };
    }
    return result;
  }

  private async authorizedFilter(requesterId: string, type: FeedbackTargetType, id: string): Promise<Prisma.FeedbackWhereInput> {
    if (type === 'EXPLANATION') {
      const problem = await this.prisma.problem.findFirst({
        where: { ...visibleProblemWhere(requesterId), id }, select: { id: true },
      });
      if (!problem) throw new NotFoundException('Feedback target not found');
      // Shared curriculum has no student owner. Do not expose other raters' comments.
      return { raterId: requesterId };
    }
    let target: { userId: string } | null;
    if (type === 'AI_INSIGHT') target = await this.prisma.lLMAnalysisLog.findUnique({ where: { id }, select: { userId: true } });
    else if (type === 'WEEKLY_REPORT') target = await this.prisma.weeklyReport.findUnique({ where: { id }, select: { userId: true } });
    else if (type === 'NEXT_PROBLEM') target = await this.prisma.recommendationLog.findUnique({ where: { id }, select: { userId: true } });
    else throw new BadRequestException('Unsupported feedback target');
    if (!target) throw new NotFoundException('Feedback target not found');
    await this.studentAccess.assertAccess(requesterId, target.userId);
    return {};
  }
}
