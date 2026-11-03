import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AssignmentStatus, UserRole } from '@prisma/client';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { StorageService } from '../../infrastructure/storage/storage.service';
import { parseGradingProgress } from '../assignment-grading/grading-progress.util';
import {
  isTrialEmail,
  TRIAL_CLASS_ID,
  TRIAL_STUDENT_COUNT,
  trialStudentId,
} from './trial.constants';
import { TeacherClassroomService } from './teacher-classroom.service';

@Injectable()
export class TrialService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly classroom: TeacherClassroomService,
    private readonly storage: StorageService,
  ) {}

  async overview(userId: string) {
    await this.requireTeacher(userId);
    const classRoom = await this.prisma.teacherClass.findUnique({
      where: { id: TRIAL_CLASS_ID },
      select: { id: true, name: true, subject: true, gradeLevel: true },
    });
    if (!classRoom) throw new NotFoundException('Trial class is not ready');

    const assignment = await this.prisma.classAssignment.findFirst({
      where: { classId: TRIAL_CLASS_ID, status: { not: AssignmentStatus.CLOSED } },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        title: true,
        status: true,
        fileUrl: true,
        fileName: true,
        totalMarks: true,
      },
    });
    const published = assignment?.status === AssignmentStatus.PUBLISHED;
    const students = await this.prisma.user.findMany({
      where: { id: { in: Array.from({ length: TRIAL_STUDENT_COUNT }, (_, index) => trialStudentId(index + 1)) } },
      orderBy: { id: 'asc' },
      select: { id: true, name: true },
    });
    const submissions = assignment
      ? await this.prisma.assignmentSubmission.findMany({
          where: { assignmentId: assignment.id, studentId: { in: students.map((student) => student.id) } },
          select: {
            studentId: true,
            status: true,
            gradingStatus: true,
            marksScored: true,
            maxMarks: true,
            releasedToStudentAt: true,
          },
        })
      : [];
    const byStudent = new Map(submissions.map((row) => [row.studentId, row]));

    return {
      classId: classRoom.id,
      ready: Boolean(assignment?.fileUrl),
      uploadsOpen: published,
      paper: assignment?.fileUrl
        ? {
            assignmentId: assignment.id,
            title: assignment.title,
            fileName: assignment.fileName,
            fileUrl: this.storage?.publicPath(assignment.fileUrl) ?? assignment.fileUrl,
            totalMarks: assignment.totalMarks,
            status: assignment.status,
          }
        : null,
      students: students.map((student, index) => {
        const submission = byStudent.get(student.id);
        return {
          slot: index + 1,
          id: student.id,
          name: student.name,
          submitted: Boolean(submission && submission.status !== 'NOT_STARTED'),
          gradingStatus: submission?.gradingStatus ?? null,
          released: Boolean(submission?.releasedToStudentAt),
          marksScored: submission?.releasedToStudentAt ? submission.marksScored : null,
          maxMarks: submission?.releasedToStudentAt ? submission.maxMarks : null,
        };
      }),
    };
  }

  async student(userId: string, slot: number) {
    await this.requireTeacher(userId);
    const studentId = this.studentId(slot);
    const assignment = await this.publishedOrLatest();
    const submission = assignment
      ? await this.prisma.assignmentSubmission.findUnique({
          where: { assignmentId_studentId: { assignmentId: assignment.id, studentId } },
          select: {
            id: true,
            status: true,
            gradingStatus: true,
            gradingProgress: true,
            gradingSummary: true,
            answerText: true,
            submittedAt: true,
            marksScored: true,
            maxMarks: true,
            releasedToStudentAt: true,
          },
        })
      : null;
    return {
      slot,
      studentId,
      name: `Student ${slot}`,
      classId: TRIAL_CLASS_ID,
      assignmentId: assignment?.id ?? null,
      uploadsOpen: assignment?.status === AssignmentStatus.PUBLISHED,
      paperTitle: assignment?.title ?? null,
      submission: submission
        ? {
            id: submission.id,
            status: submission.status,
            gradingStatus: submission.gradingStatus,
            gradingProgress: parseGradingProgress(submission.gradingProgress),
            gradingError: null,
            submittedAt: submission.submittedAt,
            releasedToStudentAt: submission.releasedToStudentAt,
            marksScored: submission.releasedToStudentAt ? submission.marksScored : null,
            maxMarks: submission.releasedToStudentAt ? submission.maxMarks : null,
          }
        : null,
    };
  }

  async submit(
    userId: string,
    slot: number,
    payload: { answerText?: string; files?: Express.Multer.File[]; pageNumbers?: number[] },
  ) {
    await this.requireTeacher(userId);
    const assignment = await this.publishedOrLatest();
    if (!assignment || assignment.status !== AssignmentStatus.PUBLISHED) {
      throw new BadRequestException('Checking opens after the paper answers are approved.');
    }
    if (!payload.files?.length && !payload.answerText?.trim()) {
      throw new BadRequestException('Upload a PDF or photos of the answer sheet.');
    }
    return this.classroom.submitStudentAssignment(this.studentId(slot), TRIAL_CLASS_ID, assignment.id, payload);
  }

  async gradingResult(userId: string, slot: number, style: 'en' | 'hinglish') {
    await this.requireTeacher(userId);
    const assignment = await this.publishedOrLatest();
    if (!assignment) throw new NotFoundException('No paper is ready');
    return this.classroom.getStudentGradingResult(this.studentId(slot), TRIAL_CLASS_ID, assignment.id, style);
  }

  private studentId(slot: number) {
    if (!Number.isInteger(slot) || slot < 1 || slot > TRIAL_STUDENT_COUNT) {
      throw new BadRequestException('Choose a student from 1 to 10.');
    }
    return trialStudentId(slot);
  }

  private async publishedOrLatest() {
    return this.prisma.classAssignment.findFirst({
      where: { classId: TRIAL_CLASS_ID },
      orderBy: { createdAt: 'desc' },
      select: { id: true, title: true, status: true },
    });
  }

  private async requireTeacher(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, role: true },
    });
    if (!user || user.role !== UserRole.TEACHER || !isTrialEmail(user.email)) {
      throw new ForbiddenException('This page is only for the trial login.');
    }
    return user;
  }
}
