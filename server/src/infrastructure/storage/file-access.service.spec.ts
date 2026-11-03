import { NotFoundException } from '@nestjs/common';
import { FileAccessService } from './file-access.service';

describe('private file access', () => {
  let prisma: any;
  let access: FileAccessService;
  beforeEach(() => {
    prisma = {
      user: { findUnique: jest.fn().mockResolvedValue({ role: 'STUDENT' }) },
      teacherClass: { findUnique: jest.fn() }, assignmentSubmission: { findFirst: jest.fn() },
      classEnrollment: { findFirst: jest.fn() }, classAssignment: { findFirst: jest.fn() },
      classKnowledgeItem: { findFirst: jest.fn() },
    };
    access = new FileAccessService(prisma, { get: () => 'ops@example.test' } as any);
  });
  it.each(['pyq-attempts/alice/test.pdf', 'corrector/alice/attempt/test.png', 'student-submissions/class/assignment/alice/page.png'])('allows the owner of %s', async (key) => {
    await expect(access.assertRead('alice', key)).resolves.toBeUndefined();
  });
  it.each(['pyq-attempts/bob/test.pdf', 'corrector/bob/attempt/test.png', 'student-submissions/class/assignment/bob/page.png', 'unknown/private.pdf'])('denies another student or unknown path: %s', async (key) => {
    await expect(access.assertRead('alice', key)).rejects.toBeInstanceOf(NotFoundException);
  });
  it('denies unpublished teacher material even for an enrolled student', async () => {
    prisma.teacherClass.findUnique.mockResolvedValue({ teacherId: 'teacher' });
    prisma.classEnrollment.findFirst.mockResolvedValue({ id: 'enrollment' });
    prisma.classAssignment.findFirst.mockResolvedValue(null);
    await expect(access.assertRead('alice', 'teacher-classroom/class/worksheets/draft/assets/a.png')).rejects.toBeInstanceOf(NotFoundException);
  });
  it('allows the class teacher to open a published question paper', async () => {
    prisma.user.findUnique.mockResolvedValue({ role: 'TEACHER', emailVerifiedAt: new Date() });
    prisma.teacherClass.findUnique.mockResolvedValue({ teacherId: 'alice', archivedAt: null });
    prisma.classAssignment.findFirst.mockResolvedValue({ id: 'assignment' });
    await expect(access.assertRead('alice', 'teacher-classroom/class/paper/test.pdf')).resolves.toBeUndefined();
  });
  it('allows published material for an enrolled student', async () => {
    prisma.teacherClass.findUnique.mockResolvedValue({ teacherId: 'teacher' });
    prisma.classEnrollment.findFirst.mockResolvedValue({ id: 'enrollment' });
    prisma.classAssignment.findFirst.mockResolvedValue({ id: 'assignment' });
    await expect(access.assertRead('alice', 'teacher-classroom/class/worksheets/draft/assets/a.png')).resolves.toBeUndefined();
  });
  it('does not grant file access to an unverified allowlisted email', async () => {
    prisma.user.findUnique.mockResolvedValue({ email: 'ops@example.test', emailVerifiedAt: null });
    await expect(access.assertRead('alice', 'pyq-attempts/bob/test.pdf')).rejects.toBeInstanceOf(NotFoundException);
  });
});
