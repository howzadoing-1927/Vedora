import bcrypt from 'bcrypt';
import {
  ClassEnrollmentStatus,
  GradeLevel,
  PrismaClient,
  UserRole,
} from '@prisma/client';

const prisma = new PrismaClient();

const PASSWORD = 'password1234';

const TEACHER_ID = 'test-teacher-12a';
const TEACHER_EMAIL = 'test.teacher@vedora.local';
const TEACHER_NAME = 'Test Teacher';

const CLASS_ID = 'test-class-12a';
const CLASS_NAME = 'Class 12A';
const JOIN_CODE = 'TST-12A1';

const STUDENTS = [
  {
    id: 'test-student-12a-1',
    email: 'test.student1@vedora.local',
    name: 'Test Student One',
  },
  {
    id: 'test-student-12a-2',
    email: 'test.student2@vedora.local',
    name: 'Test Student Two',
  },
] as const;

async function ensureOnboarding(
  userId: string,
  name: string,
  role: UserRole,
  gradeLevel?: GradeLevel,
) {
  const screensViewed =
    role === UserRole.TEACHER
      ? ['account', 'role', 'done']
      : ['account', 'role', 'grade', 'done'];
  const draft =
    role === UserRole.TEACHER
      ? { name, role }
      : { name, role, gradeLevel };

  await prisma.onboardingSession.upsert({
    where: { userId },
    update: {
      entryPoint: 'email',
      currentStep: 'done',
      screensViewed,
      draft,
      completedAt: new Date(),
    },
    create: {
      userId,
      entryPoint: 'email',
      currentStep: 'done',
      screensViewed,
      draft,
      completedAt: new Date(),
    },
  });
}

async function ensureTeacher(passwordHash: string) {
  const user = await prisma.user.upsert({
    where: { email: TEACHER_EMAIL },
    update: {
      id: TEACHER_ID,
      name: TEACHER_NAME,
      passwordHash,
      role: UserRole.TEACHER,
      gradeLevel: null,
      schoolLevel: null,
      studyGoal: null,
      emailVerifiedAt: new Date(),
      country: 'IN',
      deletedAt: null,
    },
    create: {
      id: TEACHER_ID,
      email: TEACHER_EMAIL,
      passwordHash,
      name: TEACHER_NAME,
      role: UserRole.TEACHER,
      emailVerifiedAt: new Date(),
      examDate: new Date('2031-03-31T00:00:00.000Z'),
      targetGrade: 12,
      country: 'IN',
    },
  });

  await ensureOnboarding(user.id, TEACHER_NAME, UserRole.TEACHER);
  return user;
}

async function ensureClass(teacherId: string) {
  return prisma.teacherClass.upsert({
    where: { id: CLASS_ID },
    update: {
      teacherId,
      name: CLASS_NAME,
      subject: 'math',
      gradeLevel: GradeLevel.CLASS_12,
      section: 'A',
      currentChapter: 'Relations and Functions',
      currentTopic: 'Relations and Functions',
      description: 'Test classroom for local development.',
      joinCode: JOIN_CODE,
      joinCodeEnabled: true,
      joinCodeExpiresAt: null,
      archivedAt: null,
    },
    create: {
      id: CLASS_ID,
      teacherId,
      name: CLASS_NAME,
      subject: 'math',
      gradeLevel: GradeLevel.CLASS_12,
      section: 'A',
      currentChapter: 'Relations and Functions',
      currentTopic: 'Relations and Functions',
      description: 'Test classroom for local development.',
      joinCode: JOIN_CODE,
      joinCodeEnabled: true,
    },
  });
}

async function ensureStudent(
  student: (typeof STUDENTS)[number],
  passwordHash: string,
) {
  const user = await prisma.user.upsert({
    where: { email: student.email },
    update: {
      id: student.id,
      name: student.name,
      passwordHash,
      role: UserRole.STUDENT,
      gradeLevel: GradeLevel.CLASS_12,
      schoolLevel: 'HIGH',
      studyGoal: 'BOARD',
      emailVerifiedAt: new Date(),
      examDate: new Date('2027-03-15T00:00:00.000Z'),
      targetGrade: 12,
      country: 'IN',
      deletedAt: null,
    },
    create: {
      id: student.id,
      email: student.email,
      passwordHash,
      name: student.name,
      role: UserRole.STUDENT,
      gradeLevel: GradeLevel.CLASS_12,
      schoolLevel: 'HIGH',
      studyGoal: 'BOARD',
      emailVerifiedAt: new Date(),
      examDate: new Date('2027-03-15T00:00:00.000Z'),
      targetGrade: 12,
      country: 'IN',
    },
  });

  await ensureOnboarding(user.id, student.name, UserRole.STUDENT, GradeLevel.CLASS_12);
  return user;
}

async function ensureEnrollment(classId: string, studentId: string) {
  await prisma.classEnrollment.upsert({
    where: {
      classId_studentId: { classId, studentId },
    },
    update: {
      status: ClassEnrollmentStatus.ACTIVE,
      archivedAt: null,
    },
    create: {
      id: `test-enrollment-${classId}-${studentId}`,
      classId,
      studentId,
      status: ClassEnrollmentStatus.ACTIVE,
    },
  });
}

function printCredentials() {
  console.log('\n========================================');
  console.log('  Test classroom ready for local dev');
  console.log('========================================\n');
  console.log('Accounts:\n');
  console.log(`  Teacher:   ${TEACHER_EMAIL}  /  ${PASSWORD}`);
  for (const student of STUDENTS) {
    console.log(`  Student:   ${student.email}  /  ${PASSWORD}`);
  }
  console.log('\nClass:\n');
  console.log(`  Name:      ${CLASS_NAME}`);
  console.log(`  Join code: ${JOIN_CODE}`);
  console.log('\nURLs:\n');
  console.log('  Login:         http://localhost:5173/login   (must include :5173)');
  console.log('  Teacher home:  http://localhost:5173/app/teacher');
  console.log('  Student home:  http://localhost:5173/app');
  console.log(`  Join class:    http://localhost:5173/app/join-class/${JOIN_CODE}`);
  console.log('  API:           http://localhost:4000/api/v1');
  console.log('\n========================================\n');
}

async function main() {
  console.log('🌱 Seeding test classroom (teacher + Class 12A + 2 students)...');

  const passwordHash = await bcrypt.hash(PASSWORD, 10);
  const teacher = await ensureTeacher(passwordHash);
  const classRoom = await ensureClass(teacher.id);

  for (const studentSeed of STUDENTS) {
    const student = await ensureStudent(studentSeed, passwordHash);
    await ensureEnrollment(classRoom.id, student.id);
  }

  printCredentials();
}

main()
  .catch((error) => {
    console.error('❌ Test classroom seed failed:', error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
