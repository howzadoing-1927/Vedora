import { ForbiddenException } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { StudentDataAccessGuard } from './student-data-access.guard';
import { CognitiveController } from '../../modules/cognitive/cognitive.controller';
import { MemoryController } from '../../modules/memory/memory.controller';
import { EvidenceController } from '../../modules/evidence/evidence.controller';
import { AdminGuard } from './admin.guard';

describe('StudentDataAccessGuard', () => {
  let prisma: any;
  let guard: StudentDataAccessGuard;
  beforeEach(() => {
    prisma = { user: { findUnique: jest.fn() }, classEnrollment: { findFirst: jest.fn() } };
    guard = new StudentDataAccessGuard(prisma, { get: () => 'ops@example.test' } as any);
  });
  it('allows only the authenticated user for self access', async () => {
    await expect(guard.assertAccess('alice', 'alice')).resolves.toBe(true);
    await expect(guard.assertAccess(undefined, 'alice')).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
  });
  it('resolves me from the verified request identity', async () => {
    await expect(guard.canActivate({ switchToHttp: () => ({ getRequest: () => ({ user: { id: 'alice' }, params: { userId: 'me' } }) }) } as any)).resolves.toBe(true);
  });
  it.each(['STUDENT', 'PARENT'])('denies %s access to another student, including email-only parent links', async (role) => {
    prisma.user.findUnique.mockResolvedValueOnce({ role, childOfUserId: 'bob' }).mockResolvedValueOnce({ role: 'STUDENT' });
    await expect(guard.assertAccess('alice', 'bob')).rejects.toBeInstanceOf(ForbiddenException);
  });
  it('does not grant a teacher access just because the school matches', async () => {
    prisma.user.findUnique.mockResolvedValueOnce({ role: 'TEACHER', tenantId: 'school' }).mockResolvedValueOnce({ role: 'STUDENT', tenantId: 'school' });
    prisma.classEnrollment.findFirst.mockResolvedValue(null);
    await expect(guard.assertAccess('teacher', 'bob')).rejects.toBeInstanceOf(ForbiddenException);
  });
  it('allows an assigned teacher using active enrollment', async () => {
    prisma.user.findUnique.mockResolvedValueOnce({ role: 'TEACHER' }).mockResolvedValueOnce({ role: 'STUDENT' });
    prisma.classEnrollment.findFirst.mockResolvedValue({ id: 'enrollment' });
    await expect(guard.assertAccess('teacher', 'bob')).resolves.toBe(true);
    expect(prisma.classEnrollment.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ studentId: 'bob', status: 'ACTIVE', archivedAt: null, classRoom: { teacherId: 'teacher', archivedAt: null } }) }));
  });
  it('denies an unverified allowlisted email and a bare admin role', async () => {
    prisma.user.findUnique.mockResolvedValueOnce({ role: 'ADMIN', email: 'ops@example.test', emailVerifiedAt: null }).mockResolvedValueOnce({ role: 'STUDENT' });
    await expect(guard.assertAccess('admin', 'bob')).rejects.toBeInstanceOf(ForbiddenException);
  });
  it('allows a verified allowlisted administrator', async () => {
    prisma.user.findUnique.mockResolvedValue({ email: 'ops@example.test', emailVerifiedAt: new Date() });
    await expect(guard.assertAccess('admin', 'bob')).resolves.toBe(true);
  });
  it('denies a principal from another school', async () => {
    prisma.user.findUnique.mockResolvedValueOnce({ role: 'PRINCIPAL', tenantId: 'school-a' }).mockResolvedValueOnce({ role: 'STUDENT', tenantId: 'school-b' });
    await expect(guard.assertAccess('principal', 'bob')).rejects.toBeInstanceOf(ForbiddenException);
  });
  it('protects every previously unguarded student endpoint and the review queue', () => {
    for (const handler of [CognitiveController.prototype.getStudentProfile, MemoryController.prototype.getPrerequisites, MemoryController.prototype.getPersonalizationContext, EvidenceController.prototype.getConceptEvidence]) {
      expect(Reflect.getMetadata(GUARDS_METADATA, handler)).toContain(StudentDataAccessGuard);
    }
    expect(Reflect.getMetadata(GUARDS_METADATA, CognitiveController.prototype.listPendingReviews)).toContain(AdminGuard);
  });
});
