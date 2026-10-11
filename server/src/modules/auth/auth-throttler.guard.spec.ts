import { authThrottleTracker, isLoginPath } from './auth-throttler.guard';

describe('authThrottleTracker', () => {
  it('keys POST /auth/login by IP and normalized email', () => {
    expect(
      authThrottleTracker({
        ip: '10.1.1.8',
        originalUrl: '/api/v1/auth/login',
        body: { email: '  Student.01@School.edu ' },
      }),
    ).toBe('login:10.1.1.8|student.01@school.edu');
  });

  it('keys POST /auth/login by IP and phone when email is absent', () => {
    expect(
      authThrottleTracker({
        ip: '10.1.1.8',
        originalUrl: '/api/v1/auth/login',
        body: { phone: '+91 98765 43210' },
      }),
    ).toBe('login:10.1.1.8|919876543210');
  });

  it('does not collapse a NAT of many emails onto one login bucket', () => {
    const a = authThrottleTracker({
      ip: '10.1.1.8',
      url: '/api/v1/auth/login',
      body: { email: 'a@vedora.load' },
    });
    const b = authThrottleTracker({
      ip: '10.1.1.8',
      url: '/api/v1/auth/login',
      body: { email: 'b@vedora.load' },
    });
    expect(a).not.toBe(b);
  });

  it('keeps register (and other auth) keyed by IP only', () => {
    expect(
      authThrottleTracker({
        ip: '10.1.1.8',
        originalUrl: '/api/v1/auth/register',
        body: { email: 'new@vedora.load' },
      }),
    ).toBe('10.1.1.8');
  });

  it('keeps unsigned signup keyed by IP even when a load-test email is present', () => {
    expect(
      authThrottleTracker({
        ip: '10.1.1.8',
        originalUrl: '/api/v1/auth/request-signup-otp',
        body: { email: 'visitor-vs1-1@vedora.load' },
      }),
    ).toBe('10.1.1.8');
  });

  it('keys signed load-test signup routes per email instead of IP', () => {
    const previous = process.env.LOADTEST_SIGNUP_SECRET;
    process.env.LOADTEST_SIGNUP_SECRET = 'unit-test-secret-value';
    try {
      expect(
        authThrottleTracker({
          ip: '10.1.1.8',
          originalUrl: '/api/v1/auth/request-signup-otp',
          headers: { 'x-vedora-loadtest': 'unit-test-secret-value' },
          body: { email: 'visitor-vs1-1@vedora.load' },
        }),
      ).toBe('loadtest-signup:visitor-vs1-1@vedora.load');
      expect(
        authThrottleTracker({
          ip: '10.1.1.8',
          originalUrl: '/api/v1/auth/verify-signup-otp',
          headers: { 'x-vedora-loadtest': 'unit-test-secret-value' },
          body: { email: 'visitor-vs1-2@vedora.load', code: '123456' },
        }),
      ).toBe('loadtest-signup:visitor-vs1-2@vedora.load');
      expect(
        authThrottleTracker({
          ip: '10.1.1.8',
          originalUrl: '/api/v1/auth/finish-signup',
          headers: {
            'x-vedora-loadtest': 'unit-test-secret-value',
            'x-vedora-loadtest-email': 'visitor-vs1-3@vedora.load',
          },
          body: { ticket: 't', name: 'A', password: 'password1' },
        }),
      ).toBe('loadtest-signup:visitor-vs1-3@vedora.load');
    } finally {
      if (previous == null) delete process.env.LOADTEST_SIGNUP_SECRET;
      else process.env.LOADTEST_SIGNUP_SECRET = previous;
    }
  });

  it('prefers req.ips from a trusted proxy', () => {
    expect(
      authThrottleTracker({
        ip: '127.0.0.1',
        ips: ['203.0.113.9'],
        originalUrl: '/api/v1/auth/login',
        body: { email: 'a@x.com' },
      }),
    ).toBe('login:203.0.113.9|a@x.com');
  });

  it('matches login paths with or without a trailing slash', () => {
    expect(isLoginPath('/api/v1/auth/login')).toBe(true);
    expect(isLoginPath('/api/v1/auth/login/')).toBe(true);
    expect(isLoginPath('/api/v1/auth/login?x=1')).toBe(true);
    expect(isLoginPath('/api/v1/auth/logout')).toBe(false);
  });
});
