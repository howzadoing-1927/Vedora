import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, SchoolLevel } from '@prisma/client';
import { GradeLevel } from '../../common/enums/unit.enum';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import {
  INACTIVE_PROMO_MESSAGE,
  resolveSignupPromo,
} from '../access/student-access';
import { CompleteOnboardingDto, StudentStream } from './dto/complete-onboarding.dto';
import { UpdateOnboardingSessionDto } from './dto/update-onboarding-session.dto';

function schoolLevelFromGrade(gradeLevel: GradeLevel): SchoolLevel {
  if (gradeLevel === 'CLASS_6' || gradeLevel === 'CLASS_7' || gradeLevel === 'CLASS_8') {
    return SchoolLevel.MIDDLE;
  }
  return SchoolLevel.HIGH;
}

function needsStream(gradeLevel: GradeLevel) {
  return gradeLevel === 'CLASS_11' || gradeLevel === 'CLASS_12';
}

@Injectable()
export class OnboardingService {
  constructor(private readonly prisma: PrismaService) {}

  async getSession(userId: string) {
    return this.prisma.onboardingSession.findUnique({
      where: { userId },
    });
  }

  async updateSession(userId: string, dto: UpdateOnboardingSessionDto) {
    const existing = await this.prisma.onboardingSession.findUnique({
      where: { userId },
    });
    const screensViewed = this.mergeScreens(existing?.screensViewed ?? [], dto);
    const draft = this.mergeDraft(existing?.draft, dto.draft);

    return this.prisma.onboardingSession.upsert({
      where: { userId },
      update: {
        ...(dto.entryPoint ? { entryPoint: dto.entryPoint } : {}),
        ...(dto.currentStep ? { currentStep: dto.currentStep } : {}),
        ...(screensViewed ? { screensViewed } : {}),
        ...(draft !== undefined ? { draft: draft as Prisma.InputJsonValue } : {}),
      },
      create: {
        userId,
        entryPoint: dto.entryPoint ?? 'email',
        currentStep: dto.currentStep ?? 'role',
        screensViewed,
        ...(draft !== undefined ? { draft: draft as Prisma.InputJsonValue } : {}),
      },
    });
  }

  async complete(userId: string, dto: CompleteOnboardingDto) {
    const name = dto.name.trim();
    if (!name) {
      throw new BadRequestException('name cannot be empty');
    }

    const isStudent = dto.role === 'STUDENT';
    const schoolName = dto.schoolName?.trim() || null;
    const gradeLevel = isStudent ? dto.gradeLevel : undefined;
    const promo = isStudent ? resolveSignupPromo(dto.promoCode) : { kind: 'none' as const };

    if (promo.kind === 'invalid') {
      throw new BadRequestException(INACTIVE_PROMO_MESSAGE);
    }

    if (isStudent) {
      if (!gradeLevel) {
        throw new BadRequestException('gradeLevel is required');
      }
      if (!schoolName) {
        throw new BadRequestException('schoolName is required');
      }
      if (needsStream(gradeLevel) && !dto.stream) {
        throw new BadRequestException('stream is required for Class 11 and 12');
      }
      if (dto.board !== 'CBSE' && dto.board !== 'ICSE') {
        throw new BadRequestException('board is required');
      }
    }

    const existing = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { createdAt: true, role: true, tenantId: true, onboardingSession: { select: { completedAt: true } } },
    });
    if (!existing) {
      throw new NotFoundException('User not found');
    }
    if (dto.role !== existing.role && (existing.onboardingSession?.completedAt || existing.tenantId ||
      existing.role === 'ADMIN' || existing.role === 'PRINCIPAL')) {
      throw new BadRequestException('Account roles cannot be changed after onboarding or school assignment');
    }

    const studentGrade = isStudent && gradeLevel ? gradeLevel : null;
    const stream: StudentStream | null =
      studentGrade && needsStream(studentGrade) ? (dto.stream ?? null) : null;
    const complimentaryAccess = promo.kind === 'complimentary';
    const promoCode = promo.kind === 'complimentary' ? promo.code : null;

    const completedAt = new Date();

    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: {
          name,
          role: dto.role,
          ...(isStudent && studentGrade
            ? {
                gradeLevel: studentGrade,
                schoolName,
                stream,
                board: dto.board,
                promoCode,
                complimentaryAccess,
                trialEndsAt: null,
                schoolLevel: schoolLevelFromGrade(studentGrade),
              }
            : {
                studyGoal: null,
                gradeLevel: null,
                schoolName: null,
                stream: null,
                board: null,
                promoCode: null,
                complimentaryAccess: false,
                trialEndsAt: null,
                schoolLevel: null,
              }),
          ...(isStudent && dto.examDate ? { examDate: new Date(dto.examDate) } : {}),
        },
      });

      const session = await tx.onboardingSession.findUnique({
        where: { userId },
      });
      const screensViewed = this.mergeScreens(session?.screensViewed ?? [], {
        currentStep: 'done',
        screensViewed: ['done'],
      });
      const draft = this.mergeDraft(session?.draft, {
        name,
        role: dto.role,
        gradeLevel: gradeLevel ?? null,
        schoolName,
        stream,
        board: isStudent ? dto.board ?? null : null,
        promoCode,
        examDate: dto.examDate ?? null,
        language: dto.language ?? null,
      });

      await tx.onboardingSession.upsert({
        where: { userId },
        update: {
          currentStep: 'done',
          screensViewed,
          draft: draft as Prisma.InputJsonValue,
          completedAt,
        },
        create: {
          userId,
          entryPoint: 'email',
          currentStep: 'done',
          screensViewed,
          draft: draft as Prisma.InputJsonValue,
          completedAt,
        },
      });
    });

    return { ok: true, completedAt: completedAt.toISOString() };
  }

  private mergeScreens(existing: string[], dto: Pick<UpdateOnboardingSessionDto, 'currentStep' | 'screensViewed'>) {
    const merged = new Set(existing);
    if (dto.currentStep) {
      merged.add(dto.currentStep);
    }
    for (const value of dto.screensViewed ?? []) {
      if (value) merged.add(value);
    }
    return Array.from(merged);
  }

  private mergeDraft(current: unknown, next?: Record<string, unknown>) {
    if (!next) {
      return current as Record<string, unknown> | undefined;
    }
    const base =
      current && typeof current === 'object' && !Array.isArray(current)
        ? (current as Record<string, unknown>)
        : {};
    return { ...base, ...next };
  }
}
