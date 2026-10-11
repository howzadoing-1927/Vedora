import { BadRequestException } from '@nestjs/common';
import { OnboardingService } from './onboarding.service';

function mockPrisma(userUpdate: jest.Mock, createdAt = new Date('2026-10-10T12:00:00.000Z')) {
  const sessionFind = jest.fn().mockResolvedValue(null);
  const sessionUpsert = jest.fn();
  return {
    prisma: {
      user: { findUnique: jest.fn().mockResolvedValue({ createdAt }) },
      $transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          user: { update: userUpdate },
          onboardingSession: { findUnique: sessionFind, upsert: sessionUpsert },
        }),
    } as any,
    userUpdate,
    sessionUpsert,
  };
}

describe('OnboardingService.complete', () => {
  it('rejects changing roles after completed onboarding', async () => {
    const { prisma, userUpdate } = mockPrisma(jest.fn());
    prisma.user.findUnique.mockResolvedValue({ createdAt: new Date(), role: 'STUDENT', onboardingSession: { completedAt: new Date() } });
    await expect(new OnboardingService(prisma).complete('user-1', { name: 'Ada', role: 'TEACHER' })).rejects.toBeInstanceOf(BadRequestException);
    expect(userUpdate).not.toHaveBeenCalled();
  });
  it('grants complimentary access for YEC_STUDENT', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-10-10T12:00:00.000Z'));
    try {
      const userUpdate = jest.fn();
      const { prisma } = mockPrisma(userUpdate);
      const service = new OnboardingService(prisma);

      await service.complete('user-1', {
        name: 'Ada',
        role: 'STUDENT',
        gradeLevel: 'CLASS_12',
        schoolName: 'DPS',
        stream: 'PCM',
        promoCode: ' yec_student ',
      });

      expect(userUpdate).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        data: expect.objectContaining({
          name: 'Ada',
          role: 'STUDENT',
          gradeLevel: 'CLASS_12',
          schoolName: 'DPS',
          stream: 'PCM',
          promoCode: 'YEC_STUDENT',
          complimentaryAccess: true,
          trialEndsAt: null,
          schoolLevel: 'HIGH',
        }),
      });
    } finally {
      jest.useRealTimers();
    }
  });

  it('starts a 7-day trial when the student skips a promo code', async () => {
    const createdAt = new Date('2026-10-10T12:00:00.000Z');
    const userUpdate = jest.fn();
    const { prisma } = mockPrisma(userUpdate, createdAt);
    const service = new OnboardingService(prisma);

    await service.complete('user-1', {
      name: 'Ada',
      role: 'STUDENT',
      gradeLevel: 'CLASS_10',
      schoolName: 'KV',
    });

    expect(userUpdate).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      data: expect.objectContaining({
        complimentaryAccess: false,
        promoCode: null,
        trialEndsAt: new Date('2026-10-17T12:00:00.000Z'),
      }),
    });
  });

  it('rejects unknown promo codes without completing signup', async () => {
    const { prisma } = mockPrisma(jest.fn());
    const service = new OnboardingService(prisma);
    await expect(
      service.complete('user-1', {
        name: 'Ada',
        role: 'STUDENT',
        gradeLevel: 'CLASS_10',
        schoolName: 'KV',
        promoCode: 'WELCOME',
      }),
    ).rejects.toEqual(expect.objectContaining({ message: 'This promo code is not active.' }));
  });

  it('requires stream for Class 11 and 12', async () => {
    const { prisma } = mockPrisma(jest.fn());
    const service = new OnboardingService(prisma);
    await expect(
      service.complete('user-1', {
        name: 'Ada',
        role: 'STUDENT',
        gradeLevel: 'CLASS_11',
        schoolName: 'DPS',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('clears student profile fields for teachers', async () => {
    const userUpdate = jest.fn();
    const { prisma } = mockPrisma(userUpdate);
    const service = new OnboardingService(prisma);

    await service.complete('user-1', {
      name: 'Priya',
      role: 'TEACHER',
      gradeLevel: 'CLASS_10',
      schoolName: 'Ignored',
    });

    expect(userUpdate).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      data: expect.objectContaining({
        role: 'TEACHER',
        gradeLevel: null,
        schoolName: null,
        stream: null,
        promoCode: null,
        complimentaryAccess: false,
        trialEndsAt: null,
      }),
    });
  });
});
