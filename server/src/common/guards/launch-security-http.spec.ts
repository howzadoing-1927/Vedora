import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import { JwtStrategy } from '../../modules/auth/strategies/jwt.strategy';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { StudentDataAccessGuard } from './student-data-access.guard';
import { AdminGuard } from './admin.guard';
import { CognitiveController } from '../../modules/cognitive/cognitive.controller';
import { CognitiveProfileService } from '../../modules/cognitive/cognitive-profile.service';
import { MemoryController } from '../../modules/memory/memory.controller';
import { MemoryRetrievalService } from '../../modules/memory/memory-retrieval.service';
import { GraphQueryService } from '../../modules/memory/graph-query.service';
import { PersonalizationContextService } from '../../modules/memory/consolidation/personalization-context.service';
import { EvidenceController } from '../../modules/evidence/evidence.controller';
import { EvidenceService } from '../../modules/evidence/evidence.service';
import { ServeFileController } from '../../modules/teacher-classroom/teacher-classroom.controller';
import { StorageService } from '../../infrastructure/storage/storage.service';
import { FileAccessService } from '../../infrastructure/storage/file-access.service';
import { ThrottlerModule } from '@nestjs/throttler';
import { MathHelperController } from '../../modules/math-helper/math-helper.controller';
import { MathHelperService } from '../../modules/math-helper/math-helper.service';
import { AiThrottlerGuard } from './ai-throttler.guard';
import { FeedbackController } from '../../modules/feedback/feedback.controller';
import { FeedbackService } from '../../modules/feedback/feedback.service';
import { TeacherOverrideService } from '../../modules/feedback/teacher-override.service';
import { RecommendationsController } from '../../modules/recommendations/recommendations.controller';
import { AdaptiveNextProblemService } from '../../modules/recommendations/services/adaptive-next-problem.service';
import { RecommendationEngineService } from '../../modules/recommendations/recommendation-engine.service';
import { SimilarProblemService } from '../../modules/recommendations/services/similar-problem.service';
import { ReviewScheduleService } from '../../modules/recommendations/services/review-schedule.service';
import { RecommendationMetricsService } from '../../modules/recommendations/services/recommendation-metrics.service';
import { StudentsController } from '../../modules/students/students.controller';
import { StudentsService } from '../../modules/students/students.service';

describe('launch HTTP security boundaries (synthetic data only)', () => {
  let app: INestApplication;
  const secret = 'isolated-launch-regression-secret-32-chars';
  const jwt = new JwtService({ secret });
  const token = (id: string, expiresIn = 60) => jwt.sign({ sub: id }, { expiresIn });
  const storage = { resolveKey: (key: string) => key, read: jest.fn().mockResolvedValue({ buffer: Buffer.from('synthetic-answer'), contentType: 'application/pdf' }) };
  const writeMastery = jest.fn(async ({ where, data }: any) => ({ id: where.id, userId: where.userId, ...data }));
  const writeRecommendation = jest.fn(async ({ where, data }: any) => ({ id: where.id, userId: where.userId, ...data }));
  const createFeedback = jest.fn(async ({ data }: any) => data);
  const savePyqSolution = jest.fn(async () => ({ saved: true }));
  beforeAll(async () => {
    const users: Record<string, any> = {
      alice: { id: 'alice', role: 'STUDENT', tenantId: 'school-a' },
      bob: { id: 'bob', role: 'STUDENT', tenantId: 'school-b' },
      teacher: { id: 'teacher', role: 'TEACHER' },
      ops: { id: 'ops', role: 'ADMIN', email: 'ops@example.test', emailVerifiedAt: new Date() },
      deleted: { id: 'deleted', role: 'STUDENT', deletedAt: new Date() },
    };
    const prisma = {
      user: { findUnique: jest.fn(async ({ where }: any) => users[where.id] ?? null) },
      classEnrollment: { findFirst: jest.fn(async ({ where }: any) => where.studentId === 'alice' && where.classRoom.teacherId === 'teacher' ? { id: 'assigned-alice' } : null) },
      teacherClass: { findUnique: jest.fn().mockResolvedValue(null) },
      assignmentSubmission: { findFirst: jest.fn().mockResolvedValue(null) },
      masteryTrajectory: {
        findUnique: async ({ where }: any) => ({ id: where.id, userId: where.id.startsWith('alice-') ? 'alice' : 'bob', masteryScore: 25 }),
        update: writeMastery,
      },
      teacherOverride: { create: async ({ data }: any) => data, findMany: async ({ where }: any) => [{ userId: where.userId }] },
      weeklyReport: { findUnique: async ({ where }: any) => ({ userId: where.id.startsWith('alice-') ? 'alice' : 'bob' }) },
      lLMAnalysisLog: { findUnique: async ({ where }: any) => ({ userId: where.id.startsWith('alice-') ? 'alice' : 'bob' }) },
      recommendationLog: {
        findUnique: async ({ where }: any) => ({ userId: where.id.startsWith('alice-') ? 'alice' : 'bob' }),
        findFirst: async ({ where }: any) => where.id === `${where.userId}-recommendation` ? { id: where.id } : null,
        update: writeRecommendation,
      },
      problem: { findFirst: async ({ where }: any) => where.id === 'public-problem' ? { id: where.id } : null },
      feedback: { create: createFeedback, findMany: async ({ where }: any) => [
        { raterId: 'alice', raterType: 'STUDENT', comment: 'Alice private comment', aiInsightRating: 4 },
        { raterId: 'bob', raterType: 'STUDENT', comment: 'Bob private comment', aiInsightRating: 3 },
      ].filter((row) => !where.raterId || row.raterId === where.raterId) },
    };
    const module = await Test.createTestingModule({
      imports: [ThrottlerModule.forRoot([{ name: 'default', ttl: 60_000, limit: 120 }, { name: 'auth', ttl: 60_000, limit: 30 }])],
      controllers: [CognitiveController, MemoryController, EvidenceController, ServeFileController, MathHelperController, FeedbackController, RecommendationsController, StudentsController],
      providers: [JwtStrategy, StudentDataAccessGuard, AdminGuard, FileAccessService, AiThrottlerGuard,
        FeedbackService, TeacherOverrideService, AdaptiveNextProblemService,
        { provide: StudentsService, useValue: { saveStudyPyqSolution: savePyqSolution, listStudyPyqs: () => [{ id: 'public-paper' }] } },
        ...[RecommendationEngineService, SimilarProblemService, ReviewScheduleService, RecommendationMetricsService].map((provide) => ({ provide, useValue: {} })),
        { provide: MathHelperService, useValue: { health: () => ({ status: 'synthetic' }) } },
        { provide: ConfigService, useValue: { get: (key: string) => key === 'jwt.accessSecret' ? secret : key === 'ADMIN_EMAILS' ? 'ops@example.test' : undefined } },
        { provide: PrismaService, useValue: prisma },
        { provide: CognitiveProfileService, useValue: { getStudentCognitiveProfile: (id: string) => ({ owner: id }), listPendingReviews: () => [] } },
        { provide: MemoryRetrievalService, useValue: { buildStudentProfile: (id: string) => ({ owner: id }) } },
        { provide: GraphQueryService, useValue: { missingPrerequisites: (id: string) => ({ owner: id }) } },
        { provide: PersonalizationContextService, useValue: { getPersonalizationContext: ({ userId }: any) => ({ owner: userId }) } },
        { provide: EvidenceService, useValue: { listForConcept: (id: string) => ({ owner: id }) } },
        { provide: StorageService, useValue: storage },
      ],
    }).compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api/v1');
    await app.init();
  });
  afterAll(async () => { if (app) await app.close(); });
  const paths = [
    '/cognitive/students/bob/profile', '/memory/students/bob/concepts/C1/prerequisites',
    '/memory/students/bob/personalization-context', '/students/bob/concepts/C1/evidence',
  ];
  it.each(paths)('rejects an anonymous request to %s', async (path) => {
    await request(app.getHttpServer()).get('/api/v1' + path).expect(401);
  });
  it.each(paths)('rejects Alice requesting Bob through %s', async (path) => {
    await request(app.getHttpServer()).get('/api/v1' + path).set('Authorization', `Bearer ${token('alice')}`).expect(403);
  });
  it.each(paths)('allows self access through %s', async (path) => {
    const res = await request(app.getHttpServer()).get('/api/v1' + path.replace('/bob/', '/alice/')).set('Authorization', `Bearer ${token('alice')}`).expect(200);
    expect(res.body.owner).toBe('alice');
  });
  it('rejects forged, expired, and deleted-account tokens', async () => {
    for (const credential of [new JwtService({ secret: 'wrong-secret' }).sign({ sub: 'alice' }), token('alice', -1), token('deleted')]) {
      await request(app.getHttpServer()).get('/api/v1/memory/profile').set('Authorization', `Bearer ${credential}`).expect(401);
    }
  });
  it('restricts the pending review queue to verified administrators', async () => {
    await request(app.getHttpServer()).get('/api/v1/cognitive/reviews/pending').set('Authorization', `Bearer ${token('alice')}`).expect(403);
    await request(app.getHttpServer()).get('/api/v1/cognitive/reviews/pending').set('Authorization', `Bearer ${token('ops')}`).expect(200);
  });
  it('denies private file bytes before touching storage', async () => {
    storage.read.mockClear();
    await request(app.getHttpServer()).get('/api/v1/files/pyq-attempts/bob/test.pdf').set('Authorization', `Bearer ${token('alice')}`).expect(404);
    expect(storage.read).not.toHaveBeenCalled();
    const res = await request(app.getHttpServer()).get('/api/v1/files/pyq-attempts/alice/test.pdf').set('Authorization', `Bearer ${token('alice')}`).expect(200);
    expect(res.headers['cache-control']).toBe('private, no-store');
  });
  it('enforces a per-user AI endpoint limit without blocking another student on the same IP', async () => {
    await request(app.getHttpServer()).get('/api/v1/math-helper/health').expect(401);
    for (let n = 0; n < 30; n++) {
      await request(app.getHttpServer()).get('/api/v1/math-helper/health').set('Authorization', `Bearer ${token('alice')}`).expect(200);
    }
    await request(app.getHttpServer()).get('/api/v1/math-helper/health').set('Authorization', `Bearer ${token('alice')}`).expect(429);
    await request(app.getHttpServer()).get('/api/v1/math-helper/health').set('Authorization', `Bearer ${token('bob')}`).expect(200);
  });
  it('blocks a student from changing mastery, including their own mastery', async () => {
    writeMastery.mockClear();
    for (const owner of ['alice', 'bob']) {
      await request(app.getHttpServer()).post('/api/v1/teacher-overrides').set('Authorization', `Bearer ${token('alice')}`)
        .send({ studentUserId: owner, targetType: 'MASTERY', targetId: `${owner}-mastery`, afterValue: { masteryScore: 100 }, reason: 'synthetic' }).expect(403);
    }
    expect(writeMastery).not.toHaveBeenCalled();
  });
  it('preserves assigned teacher writes and rejects unrelated or disguised target owners', async () => {
    writeMastery.mockClear();
    const change = { targetType: 'MASTERY', afterValue: { masteryScore: 70 }, reason: 'synthetic' };
    await request(app.getHttpServer()).post('/api/v1/teacher-overrides').set('Authorization', `Bearer ${token('teacher')}`)
      .send({ ...change, studentUserId: 'bob', targetId: 'bob-mastery' }).expect(403);
    await request(app.getHttpServer()).post('/api/v1/teacher-overrides').set('Authorization', `Bearer ${token('teacher')}`)
      .send({ ...change, studentUserId: 'alice', targetId: 'bob-mastery' }).expect(404);
    expect(writeMastery).not.toHaveBeenCalled();
    await request(app.getHttpServer()).post('/api/v1/teacher-overrides').set('Authorization', `Bearer ${token('teacher')}`)
      .send({ ...change, studentUserId: 'alice', targetId: 'alice-mastery' }).expect(201);
    expect(writeMastery).toHaveBeenCalledTimes(1);
  });
  it.each(['AI_INSIGHT', 'WEEKLY_REPORT', 'NEXT_PROBLEM'])('protects %s feedback and its averages', async (type) => {
    for (const suffix of ['', '/average']) {
      await request(app.getHttpServer()).get(`/api/v1/feedback/by-target/${type}/bob-target${suffix}`).set('Authorization', `Bearer ${token('alice')}`).expect(403);
      await request(app.getHttpServer()).get(`/api/v1/feedback/by-target/${type}/bob-target${suffix}`).set('Authorization', `Bearer ${token('bob')}`).expect(200);
      await request(app.getHttpServer()).get(`/api/v1/feedback/by-target/${type}/alice-target${suffix}`).set('Authorization', `Bearer ${token('teacher')}`).expect(200);
    }
  });
  it('does not expose other students comments on a shared explanation', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/feedback/by-target/EXPLANATION/public-problem').set('Authorization', `Bearer ${token('alice')}`).expect(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].raterId).toBe('alice');
  });
  it('rejects forged feedback roles before saving', async () => {
    createFeedback.mockClear();
    await request(app.getHttpServer()).post('/api/v1/feedback').set('Authorization', `Bearer ${token('alice')}`)
      .send({ targetType: 'EXPLANATION', targetId: 'public-problem', raterType: 'ADMIN', aiInsightRating: 5 }).expect(403);
    expect(createFeedback).not.toHaveBeenCalled();
  });
  it('checks ownership of teacher override history', async () => {
    await request(app.getHttpServer()).get('/api/v1/students/bob/teacher-overrides').set('Authorization', `Bearer ${token('alice')}`).expect(403);
    await request(app.getHttpServer()).get('/api/v1/students/alice/teacher-overrides').set('Authorization', `Bearer ${token('teacher')}`).expect(200);
  });
  it('denies student and teacher edits to shared PYQ answer keys before writing', async () => {
    savePyqSolution.mockClear();
    for (const user of ['alice', 'teacher']) {
      await request(app.getHttpServer()).patch('/api/v1/students/study/pyqs/questions/public-question/solution')
        .set('Authorization', `Bearer ${token(user)}`).send({ solution: 'Corrupt shared answer' }).expect(403);
    }
    expect(savePyqSolution).not.toHaveBeenCalled();
  });
  it('allows verified administrators to edit shared PYQ keys and students to read papers', async () => {
    savePyqSolution.mockClear();
    await request(app.getHttpServer()).patch('/api/v1/students/study/pyqs/questions/public-question/solution')
      .set('Authorization', `Bearer ${token('ops')}`).send({ solution: 'Reviewed solution' }).expect(200);
    expect(savePyqSolution).toHaveBeenCalledWith('ops', 'public-question', expect.objectContaining({ solution: 'Reviewed solution' }));
    await request(app.getHttpServer()).get('/api/v1/students/study/pyqs')
      .set('Authorization', `Bearer ${token('alice')}`).expect(200);
  });
  it('only lets a student update their own recommendation result', async () => {
    writeRecommendation.mockClear();
    await request(app.getHttpServer()).post('/api/v1/recommendations/bob-recommendation/result').set('Authorization', `Bearer ${token('alice')}`).send({ accepted: true, userId: 'bob' }).expect(404);
    expect(writeRecommendation).not.toHaveBeenCalled();
    await request(app.getHttpServer()).post('/api/v1/recommendations/alice-recommendation/result').set('Authorization', `Bearer ${token('alice')}`).send({ accepted: true }).expect(201);
    expect(writeRecommendation).toHaveBeenCalledTimes(1);
  });
});
