import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class FileAccessService {
  constructor(private readonly prisma: PrismaService, private readonly config: ConfigService) {}

  async assertRead(userId: string, key: string): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { role: true, tenantId: true, email: true, emailVerifiedAt: true, deletedAt: true },
    });
    if (!user || user.deletedAt) return this.deny();
    const admins = new Set((this.config.get<string>('ADMIN_EMAILS') ?? 'ankukumarsingh82@gmail.com,prakhar6217@gmail.com')
      .split(',').map((value) => value.trim().toLowerCase()).filter(Boolean));
    if (user.emailVerifiedAt && user.email && admins.has(user.email.toLowerCase())) return;
    const parts = key.split('/');
    if ((parts[0] === 'pyq-attempts' || parts[0] === 'corrector') && parts[1] === userId) return;
    if (parts[0] === 'student-submissions' && parts.length >= 5) {
      const [, classId, assignmentId, studentId] = parts;
      if (studentId === userId) return;
      const room = await this.prisma.teacherClass.findUnique({ where: { id: classId } });
      const submission = await this.prisma.assignmentSubmission.findFirst({
        where: { studentId, assignmentId, assignment: { classId } }, select: { id: true },
      });
      if (submission && room && !room.archivedAt && (
        (user.role === 'TEACHER' && room.teacherId === userId) ||
        (user.role === 'PRINCIPAL' && user.tenantId && room.tenantId === user.tenantId)
      )) return;
      return this.deny();
    }
    if (parts[0] === 'teacher-classroom' && parts.length >= 4 && parts[2] === 'paper') {
      const classId = parts[1];
      const room = await this.prisma.teacherClass.findUnique({ where: { id: classId } });
      if (!room || room.archivedAt) return this.deny();
      const published = await this.prisma.classAssignment.findFirst({
        where: {
          classId,
          status: { in: ['PUBLISHED', 'CLOSED'] },
          OR: [
            { fileUrl: `/uploads/${key}` },
            { worksheetDraft: { uploadedFileUrl: `/uploads/${key}` } },
          ],
        },
        select: { id: true },
      });
      if (!published) return this.deny();
      if ((user.role === 'TEACHER' && room.teacherId === userId) ||
        (user.role === 'PRINCIPAL' && user.tenantId && room.tenantId === user.tenantId)) return;
      const enrollment = await this.prisma.classEnrollment.findFirst({
        where: { studentId: userId, classId, status: 'ACTIVE', archivedAt: null },
        select: { id: true },
      });
      if (enrollment) return;
      return this.deny();
    }
    if (parts[0] === 'teacher-classroom' && parts.length >= 4 && parts[2] === 'worksheets') {
      const classId = parts[1];
      const room = await this.prisma.teacherClass.findUnique({ where: { id: classId } });
      if (!room || room.archivedAt) return this.deny();
      if ((user.role === 'TEACHER' && room.teacherId === userId) ||
        (user.role === 'PRINCIPAL' && user.tenantId && room.tenantId === user.tenantId)) return;
      const enrollment = await this.prisma.classEnrollment.findFirst({
        where: { studentId: userId, classId, status: 'ACTIVE', archivedAt: null }, select: { id: true },
      });
      if (!enrollment) return this.deny();
      const published = await this.prisma.classAssignment.findFirst({
        where: {
          classId, status: { in: ['PUBLISHED', 'CLOSED'] },
          OR: [{ worksheetDraftId: parts[3] }, { fileUrl: `/uploads/${key}` },
            { worksheetDraft: { uploadedFileUrl: `/uploads/${key}` } }],
        }, select: { id: true },
      });
      if (published) return;
      return this.deny();
    }
    // Legacy knowledge PDFs use flat keys; authorize the stored class record.
    if (parts[0] === 'teacher-classroom' && parts.length === 2) {
      const item = await this.prisma.classKnowledgeItem.findFirst({
        where: { fileUrl: `/uploads/${key}` }, include: { classRoom: true },
      });
      if (item?.createdById === userId || item?.scope === 'GLOBAL') return;
      if (item?.classRoom && !item.classRoom.archivedAt && item.scope === 'CLASS') {
        if (user.role === 'TEACHER' && item.classRoom.teacherId === userId) return;
        const enrollment = await this.prisma.classEnrollment.findFirst({
          where: { studentId: userId, classId: item.classRoom.id, status: 'ACTIVE', archivedAt: null },
          select: { id: true },
        });
        if (enrollment) return;
      }
    }
    return this.deny();
  }

  private deny(): never { throw new NotFoundException('File not found'); }
}
