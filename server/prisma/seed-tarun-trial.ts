/**
 * Trial login for Tarun Sir. No question paper is published.
 * Password: TarunSir1234
 */
import bcrypt from 'bcrypt';
import { ClassEnrollmentStatus, GradeLevel, PrismaClient, SchoolBoard, UserRole } from '@prisma/client';

const prisma = new PrismaClient();
const PASSWORD = 'TarunSir1234';
const TENANT_ID = 'tarun-trial';
const TEACHER_ID = 'tarun-trial-teacher';
const CLASS_ID = 'tarun-trial-class';

function studentId(slot: number) {
  return `tarun-trial-student-${String(slot).padStart(2, '0')}`;
}

async function main() {
  const passwordHash = await bcrypt.hash(PASSWORD, 10);
  const studentIds = Array.from({ length: 10 }, (_, index) => studentId(index + 1));
  await prisma.assignmentSubmission.deleteMany({ where: { studentId: { in: studentIds } } });
  await prisma.classAssignment.deleteMany({ where: { classId: CLASS_ID } });
  await prisma.classEnrollment.deleteMany({ where: { classId: CLASS_ID } });
  await prisma.teacherClass.deleteMany({ where: { id: CLASS_ID } });
  await prisma.user.deleteMany({ where: { id: { in: [TEACHER_ID, ...studentIds] } } });
  await prisma.tenant.deleteMany({ where: { id: TENANT_ID } });

  await prisma.tenant.create({
    data: {
      id: TENANT_ID,
      name: 'Menon Vedora trial',
      code: 'tarun-trial',
      joinToken: 'TARUN12A',
      contactEmail: 'tarunsir@menonvedora.com',
      status: 'active',
    },
  });

  const examDate = new Date('2027-02-14');
  await prisma.user.create({
    data: {
      id: TEACHER_ID,
      email: 'tarunsir@menonvedora.com',
      name: 'Tarun Sir',
      passwordHash,
      role: UserRole.TEACHER,
      tenantId: TENANT_ID,
      emailVerifiedAt: new Date(),
      examDate,
      targetGrade: 1,
      schoolName: 'Menon Vedora',
    },
  });

  for (let slot = 1; slot <= 10; slot += 1) {
    await prisma.user.create({
      data: {
        id: studentId(slot),
        email: `student${slot}@tarun.trial`,
        name: `Student ${slot}`,
        passwordHash,
        role: UserRole.STUDENT,
        tenantId: TENANT_ID,
        emailVerifiedAt: new Date(),
        examDate,
        targetGrade: 1,
        gradeLevel: GradeLevel.CLASS_10,
        board: SchoolBoard.CBSE,
        schoolName: 'Menon Vedora',
      },
    });
  }

  await prisma.teacherClass.create({
    data: {
      id: CLASS_ID,
      tenantId: TENANT_ID,
      teacherId: TEACHER_ID,
      name: 'Class 10 Mathematics',
      subject: 'math',
      board: SchoolBoard.CBSE,
      gradeLevel: GradeLevel.CLASS_10,
      section: 'A',
      description: 'Accuracy trial. The question paper is added only after its answers are reviewed.',
      joinCode: 'TRIAL12M',
      joinCodeEnabled: true,
    },
  });
  await prisma.classEnrollment.createMany({
    data: studentIds.map((id) => ({
      id: `tarun-enroll-${id}`,
      classId: CLASS_ID,
      studentId: id,
      status: ClassEnrollmentStatus.ACTIVE,
    })),
  });

  const assignments = await prisma.classAssignment.count({ where: { classId: CLASS_ID } });
  console.log(`Tarun Sir trial is ready. Assignments published: ${assignments}.`);
  console.log('Login: tarunsir@menonvedora.com / TarunSir1234');
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
