import {
  isLoadtestSignupEmail,
  isLoadtestSignupPath,
  isSignedLoadtestSignup,
  loadtestSignupTracker,
} from './loadtest-signup';

describe('loadtest signup exception', () => {
  const email = 'visitor-vs20261011abc1-12@vedora.load';
  const secret = 'unit-test-secret-value';
  const signupReq = {
    ip: '10.1.1.8',
    originalUrl: '/api/v1/auth/request-signup-otp',
    headers: { 'x-vedora-loadtest': secret },
    body: { email },
  };

  beforeEach(() => {
    process.env.LOADTEST_SIGNUP_SECRET = secret;
  });

  afterEach(() => {
    delete process.env.LOADTEST_SIGNUP_SECRET;
  });

  it('accepts harness emails and rejects other vedora.load addresses', () => {
    expect(isLoadtestSignupEmail(email)).toBe(true);
    expect(isLoadtestSignupEmail('visitor-vs1-1@vedora.load')).toBe(true);
    expect(isLoadtestSignupEmail('  VISITOR-VS1-1000@vedora.load ')).toBe(true);
    expect(isLoadtestSignupEmail('loadtest.student.01@vedora.load')).toBe(false);
    expect(isLoadtestSignupEmail('visitor-vs1-0@vedora.load')).toBe(false);
    expect(isLoadtestSignupEmail('visitor-vs1-12@gmail.com')).toBe(false);
  });

  it('matches only the three signup routes', () => {
    expect(isLoadtestSignupPath('/api/v1/auth/request-signup-otp')).toBe(true);
    expect(isLoadtestSignupPath('/api/v1/auth/verify-signup-otp/')).toBe(true);
    expect(isLoadtestSignupPath('/auth/finish-signup')).toBe(true);
    expect(isLoadtestSignupPath('/api/v1/auth/login')).toBe(false);
    expect(isLoadtestSignupPath('/api/v1/auth/register')).toBe(false);
    expect(isLoadtestSignupPath('/api/v1/auth/request-login-otp')).toBe(false);
  });

  it('is inactive when the secret is unset', () => {
    delete process.env.LOADTEST_SIGNUP_SECRET;
    expect(isSignedLoadtestSignup(signupReq)).toBe(false);
    expect(loadtestSignupTracker(signupReq)).toBeNull();
  });

  it('rejects a wrong secret, wrong email, or non-signup path', () => {
    expect(isSignedLoadtestSignup({ ...signupReq, headers: { 'x-vedora-loadtest': 'nope' } })).toBe(false);
    expect(isSignedLoadtestSignup({ ...signupReq, body: { email: 'student@vedora.load' } })).toBe(false);
    expect(isSignedLoadtestSignup({ ...signupReq, originalUrl: '/api/v1/auth/login' })).toBe(false);
  });

  it('keys signed signup requests per email, including finish-signup via header', () => {
    expect(loadtestSignupTracker(signupReq)).toBe(`loadtest-signup:${email}`);
    expect(
      loadtestSignupTracker({
        originalUrl: '/api/v1/auth/verify-signup-otp',
        headers: { 'x-vedora-loadtest': secret },
        body: { email, code: '123456' },
      }),
    ).toBe(`loadtest-signup:${email}`);
    expect(
      loadtestSignupTracker({
        originalUrl: '/api/v1/auth/finish-signup',
        headers: {
          'x-vedora-loadtest': secret,
          'x-vedora-loadtest-email': email,
        },
        body: { ticket: 't', name: 'A', password: 'password1' },
      }),
    ).toBe(`loadtest-signup:${email}`);
  });
});
