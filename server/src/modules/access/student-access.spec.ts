import {
  describeStudentAccess,
  isStudentWriteAllowed,
  resolveSignupPromo,
  SIGNUP_PROMO_ENDS_AT,
} from './student-access';

describe('resolveSignupPromo', () => {
  const before = new Date('2026-10-11T10:00:00.000Z');
  const after = new Date('2026-10-12T07:00:00.000Z');

  it('treats empty input as no code', () => {
    expect(resolveSignupPromo('', before)).toEqual({ kind: 'none' });
    expect(resolveSignupPromo('   ', before)).toEqual({ kind: 'none' });
  });

  it('accepts YEC_STUDENT before Monday noon IST', () => {
    expect(resolveSignupPromo(' yec_student ', before)).toEqual({
      kind: 'complimentary',
      code: 'YEC_STUDENT',
    });
    expect(resolveSignupPromo('YEC_STUDENT', new Date(SIGNUP_PROMO_ENDS_AT.getTime() - 1))).toEqual({
      kind: 'complimentary',
      code: 'YEC_STUDENT',
    });
  });

  it('rejects the code after the window and rejects other codes', () => {
    expect(resolveSignupPromo('YEC_STUDENT', after)).toEqual({ kind: 'invalid' });
    expect(resolveSignupPromo('WELCOME', before)).toEqual({ kind: 'invalid' });
  });
});

describe('describeStudentAccess', () => {
  const now = new Date('2026-10-18T12:00:00.000Z');

  it('leaves teachers and legacy students unlocked', () => {
    expect(describeStudentAccess({ role: 'TEACHER' }, now).status).toBe('open');
    expect(describeStudentAccess({ role: 'STUDENT', complimentaryAccess: false, trialEndsAt: null }, now).status).toBe('open');
  });

  it('marks complimentary promo students without a trial date', () => {
    expect(
      describeStudentAccess(
        { role: 'STUDENT', complimentaryAccess: true, trialEndsAt: new Date('2026-10-17T12:00:00.000Z') },
        now,
      ),
    ).toEqual({ status: 'complimentary', trialEndsAt: null });
  });

  it('leaves students open when an old trial date is still stored', () => {
    const trialEndsAt = new Date('2026-10-17T12:00:00.000Z');
    expect(describeStudentAccess({ role: 'STUDENT', trialEndsAt }, new Date('2026-10-16T12:00:00.000Z'))).toEqual({
      status: 'open',
      trialEndsAt: null,
    });
    expect(describeStudentAccess({ role: 'STUDENT', trialEndsAt }, trialEndsAt)).toEqual({
      status: 'open',
      trialEndsAt: null,
    });
  });
});

describe('isStudentWriteAllowed', () => {
  it('allows reads and account settings writes', () => {
    expect(isStudentWriteAllowed('GET', '/api/v1/student/classes')).toBe(true);
    expect(isStudentWriteAllowed('POST', '/api/v1/auth/logout')).toBe(true);
    expect(isStudentWriteAllowed('PATCH', '/api/v1/users/me')).toBe(true);
    expect(isStudentWriteAllowed('POST', '/api/v1/users/me/password')).toBe(true);
    expect(isStudentWriteAllowed('DELETE', '/api/v1/users/me')).toBe(true);
    expect(isStudentWriteAllowed('POST', '/api/v1/onboarding/complete')).toBe(true);
  });

  it('blocks learning writes', () => {
    expect(isStudentWriteAllowed('POST', '/api/v1/classes/join-code/ABC/join')).toBe(false);
    expect(isStudentWriteAllowed('POST', '/api/v1/student/classes/c1/assignments/a1/submit')).toBe(false);
    expect(isStudentWriteAllowed('POST', '/api/v1/attempts')).toBe(false);
    expect(isStudentWriteAllowed('POST', '/api/v1/concept-lessons/x/start')).toBe(false);
  });
});
