import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { StudentTrialGuard } from './student-trial.guard';

function fakeJwt(sub: string) {
  const payload = Buffer.from(JSON.stringify({ sub })).toString('base64url');
  return `header.${payload}.sig`;
}

function mockCtx(method: string, url: string, token?: string) {
  return {
    switchToHttp: () => ({
      getRequest: () => ({
        method,
        originalUrl: url,
        headers: token ? { authorization: `Bearer ${token}` } : {},
      }),
    }),
  } as ExecutionContext;
}

describe('StudentTrialGuard', () => {
  const ended = new Date('2026-10-01T00:00:00.000Z');
  const future = new Date('2026-12-01T00:00:00.000Z');

  it('allows reads and account settings without a database lookup', async () => {
    const prisma = { user: { findUnique: jest.fn() } };
    const guard = new StudentTrialGuard(prisma as any);
    await expect(guard.canActivate(mockCtx('GET', '/api/v1/student/classes', fakeJwt('u1')))).resolves.toBe(true);
    await expect(guard.canActivate(mockCtx('PATCH', '/api/v1/users/me', fakeJwt('u1')))).resolves.toBe(true);
    await expect(guard.canActivate(mockCtx('POST', '/api/v1/auth/logout', fakeJwt('u1')))).resolves.toBe(true);
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
  });

  it('blocks learning writes after the trial ends', async () => {
    const prisma = {
      user: {
        findUnique: jest.fn().mockResolvedValue({
          role: 'STUDENT',
          complimentaryAccess: false,
          trialEndsAt: ended,
        }),
      },
    };
    const guard = new StudentTrialGuard(prisma as any);
    await expect(
      guard.canActivate(mockCtx('POST', '/api/v1/classes/join-code/ABC/join', fakeJwt('u1'))),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('lets complimentary and still-active trial students write', async () => {
    const prisma = {
      user: {
        findUnique: jest
          .fn()
          .mockResolvedValueOnce({ role: 'STUDENT', complimentaryAccess: true, trialEndsAt: null })
          .mockResolvedValueOnce({ role: 'STUDENT', complimentaryAccess: false, trialEndsAt: future }),
      },
    };
    const guard = new StudentTrialGuard(prisma as any);
    await expect(
      guard.canActivate(mockCtx('POST', '/api/v1/attempts', fakeJwt('u1'))),
    ).resolves.toBe(true);
    await expect(
      guard.canActivate(mockCtx('POST', '/api/v1/attempts', fakeJwt('u2'))),
    ).resolves.toBe(true);
  });
});
