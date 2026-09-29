import { CanActivate, ExecutionContext, INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { HttpExceptionFilter } from '../../common/filters/http-exception.filter';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { TransformInterceptor } from '../../common/interceptors/transform.interceptor';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { ExactAnswerChecker } from './answer-check/exact-answer-checker';
import { FixtureRungContentProvider } from './content/fixture-rung-content.provider';
import {
  createTutorMemory,
  seedEligibleStudent,
  type TutorMemory,
} from './eval/in-memory-tutor-db';
import { TutorPolicyEngine } from './policy/tutor-policy.engine';
import { TutorAccessService } from './tutor-access.service';
import { TutorController } from './tutor.controller';
import { TutorService } from './tutor.service';

const SUBMISSION_ID = '11111111-1111-4111-8111-111111111111';

class HeaderUserGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<{
      headers: Record<string, string | string[] | undefined>;
      user?: { id: string };
    }>();
    const header = req.headers['x-user-id'];
    const id = Array.isArray(header) ? header[0] : header;
    req.user = { id: id || 'student-1' };
    return true;
  }
}

describe('tutor HTTP', () => {
  let app: INestApplication;
  let memory: TutorMemory;
  let baseUrl = '';
  const previous = process.env.TUTOR_ENABLED;

  beforeAll(async () => {
    process.env.TUTOR_ENABLED = 'true';
    memory = seedEligibleStudent(createTutorMemory());
    memory.submissions[0].id = SUBMISSION_ID;
    for (const grade of memory.grades) grade.submissionId = SUBMISSION_ID;

    const moduleRef = await Test.createTestingModule({
      controllers: [TutorController],
      providers: [
        TutorService,
        TutorAccessService,
        TutorPolicyEngine,
        ExactAnswerChecker,
        {
          provide: FixtureRungContentProvider,
          useFactory: () => new FixtureRungContentProvider({ allowFallback: false }),
        },
        { provide: PrismaService, useValue: memory.prisma },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useClass(HeaderUserGuard)
      .compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    // Copied from server/src/main.ts lines 103–110. bootstrap() does not export the pipe options.
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }),
    );
    app.useGlobalFilters(new HttpExceptionFilter());
    app.useGlobalInterceptors(new TransformInterceptor());
    await app.init();
    await app.listen(0, '127.0.0.1');
    baseUrl = await app.getUrl();
  });

  afterAll(async () => {
    await app.close();
    if (previous == null) delete process.env.TUTOR_ENABLED;
    else process.env.TUTOR_ENABLED = previous;
  });

  async function hitAll(sessionId: string) {
    const routes = [
      request(baseUrl).get('/api/v1/tutor/eligibility').query({ submissionId: SUBMISSION_ID }),
      request(baseUrl).post('/api/v1/tutor/sessions').send({
        submissionId: SUBMISSION_ID,
        questionNumber: 'fixture-243',
        channel: 'text',
      }),
      request(baseUrl)
        .post(`/api/v1/tutor/sessions/${sessionId}/actions`)
        .send({
          action: { type: 'end', reason: 'student_exit' },
          expectedVersion: 0,
        }),
      request(baseUrl).get(`/api/v1/tutor/sessions/${sessionId}`),
      request(baseUrl)
        .post(`/api/v1/tutor/sessions/${sessionId}/end`)
        .send({ reason: 'student_exit' }),
    ];
    const statuses: number[] = [];
    for (const call of routes) {
      const response = await call.set('x-user-id', 'student-1');
      statuses.push(response.status);
    }
    return statuses;
  }

  it('returns 404 on every route when the flag is off', async () => {
    process.env.TUTOR_ENABLED = 'false';
    const statuses = await hitAll('11111111-1111-4111-8111-111111111112');
    expect(statuses).toEqual([404, 404, 404, 404, 404]);
    expect(memory.sessions).toHaveLength(0);
    process.env.TUTOR_ENABLED = 'true';
  });

  it('creates a session, rejects another student and a malformed action', async () => {
    process.env.TUTOR_ENABLED = 'true';
    const created = await request(baseUrl)
      .post('/api/v1/tutor/sessions')
      .set('x-user-id', 'student-1')
      .send({
        submissionId: SUBMISSION_ID,
        questionNumber: 'fixture-243',
        channel: 'text',
      });
    expect(created.status).toBe(201);
    expect(created.body.data.session.policyVersion).toBe('tutor-policy@1.0.0');
    expect(created.body.data.response.text).not.toContain('270');
    const sessionId = created.body.data.session.id as string;

    const foreign = await request(baseUrl)
      .get(`/api/v1/tutor/sessions/${sessionId}`)
      .set('x-user-id', 'student-2');
    expect(foreign.status).toBe(404);

    const malformed = await request(baseUrl)
      .post(`/api/v1/tutor/sessions/${sessionId}/actions`)
      .set('x-user-id', 'student-1')
      .send({ action: { type: 'nope' }, expectedVersion: 0 });
    expect(malformed.status).toBe(400);

    const viewed = await request(baseUrl)
      .get(`/api/v1/tutor/sessions/${sessionId}`)
      .set('x-user-id', 'student-1');
    expect(viewed.status).toBe(200);
    expect(viewed.body.data.session.id).toBe(sessionId);
    expect(viewed.body.data.turns.length).toBeGreaterThan(0);
  });
});
