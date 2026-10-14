import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AuthLanding, AuthLoadingScreen } from '../components/auth/AuthLanding';
import {
  PasswordInput,
  VedoraAuthPage,
  VedoraBackButton,
  VedoraBrand,
  VedoraCta,
  VedoraError,
  VedoraField,
  VedoraFootnote,
  VedoraForm,
  VedoraHeading,
  VedoraInfo,
  VedoraTextLink,
} from '../components/auth/AuthGate';
import { clearPendingDraft, loadPendingDraft, savePendingDraft, type OnboardingRole } from '../components/auth/onboarding-draft';
import { getHomePathForRole, useAuth } from '../context/AuthContext';
import { get, patch, post, tokens } from '../lib/api';
import { buildIdentifierPayload, maskIdentifier } from '../lib/auth-identifier';
import { track } from '../lib/analytics';
import type { Lang } from '../lib/i18n';
import { captureSchoolOnboardingFromSearch, clearSchoolOnboardingMode } from '../lib/onboarding-mode';
import {
  individualStudyPath,
  needsSeniorStream,
  ONBOARDING_GRADE_LABELS,
  ONBOARDING_GRADE_LEVELS,
  parseOnboardingGradeLevel,
  parseStudentStream,
  STUDENT_STREAM_OPTIONS,
  type OnboardingGradeLevel,
  type StudentStream,
} from '../lib/student-onboarding';
import { markWhatsAppAfterSignup } from '../lib/whatsapp-community';
import '../styles/auth.css';
import '../styles/onboarding.css';

type StepKey = 'account' | 'verify' | 'profile' | 'role' | 'stream' | 'promo';

type OnboardingSession = {
  currentStep: string;
  completedAt: string | null;
  draft?: Record<string, unknown> | null;
  entryPoint: string;
};

function normalizeRole(value: unknown): OnboardingRole {
  return value === 'TEACHER' ? 'TEACHER' : 'STUDENT';
}

function apiErrorMessage(error: any, fallback: string) {
  return error?.response?.data?.error?.message ?? error?.message ?? fallback;
}

function isMissingOnboardingRoute(error: any) {
  const url = String(error?.config?.url ?? '');
  return error?.response?.status === 404 && url.includes('/onboarding/');
}

function looksLikeMissingName(name: string | null | undefined) {
  const trimmed = name?.trim() ?? '';
  if (!trimmed) return true;
  return ['learner', 'student', 'user'].includes(trimmed.toLowerCase());
}

function readDraftString(draft: Record<string, unknown>, pending: string | undefined, key: string) {
  const value = draft[key];
  if (typeof value === 'string' && value.trim()) return value;
  return pending ?? '';
}

const DEFAULT_ONBOARDING_LANG: Lang = 'en';

function loggedOutOnboardingStart(): {
  identifier: string;
  step: StepKey;
  name: string;
  role: OnboardingRole;
  ticket: string;
  gradeLevel: OnboardingGradeLevel | '';
  schoolName: string;
  stream: StudentStream | '';
  promoCode: string;
} {
  const pending = loadPendingDraft();
  const identifier = pending.email ?? '';
  let step: StepKey = 'account';
  if (pending.ticket) step = 'profile';
  else if (pending.awaitingVerification && identifier) step = 'verify';
  return {
    identifier,
    step,
    name: pending.name ?? '',
    role: normalizeRole(pending.role),
    ticket: pending.ticket ?? '',
    gradeLevel: parseOnboardingGradeLevel(pending.gradeLevel),
    schoolName: pending.schoolName ?? '',
    stream: parseStudentStream(pending.stream),
    promoCode: pending.promoCode ?? '',
  };
}

export default function OnboardingPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const schoolMode = captureSchoolOnboardingFromSearch(params);
  const { user, ready, establishSession } = useAuth();
  const loggedOutStart = !tokens.get() ? loggedOutOnboardingStart() : null;
  const [booting, setBooting] = useState(!loggedOutStart);
  const [step, setStep] = useState<StepKey>(loggedOutStart?.step ?? 'account');
  const [identifier, setIdentifier] = useState(loggedOutStart?.identifier ?? '');
  const [ticket, setTicket] = useState(loggedOutStart?.ticket ?? '');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [role, setRole] = useState<OnboardingRole>(loggedOutStart?.role ?? 'STUDENT');
  const [name, setName] = useState(loggedOutStart?.name ?? '');
  const [gradeLevel, setGradeLevel] = useState<OnboardingGradeLevel | ''>(loggedOutStart?.gradeLevel ?? '');
  const [schoolName, setSchoolName] = useState(loggedOutStart?.schoolName ?? '');
  const [stream, setStream] = useState<StudentStream | ''>(loggedOutStart?.stream ?? '');
  const [promoCode, setPromoCode] = useState(loggedOutStart?.promoCode ?? '');
  const flowLang = DEFAULT_ONBOARDING_LANG;
  const needsPassword = !user;
  const suppressSessionBootRef = useRef(false);

  useEffect(() => {
    let active = true;

    const boot = async () => {
      const pending = loadPendingDraft();
      if (!active || !ready) return;

      const pendingIdentifier = pending.email ?? '';
      setIdentifier(pendingIdentifier);
      setName(pending.name ?? '');
      setRole(normalizeRole(pending.role));
      setTicket(pending.ticket ?? '');
      setGradeLevel(parseOnboardingGradeLevel(pending.gradeLevel));
      setSchoolName(pending.schoolName ?? '');
      setStream(parseStudentStream(pending.stream));
      setPromoCode(pending.promoCode ?? '');

      if (!user) {
        if (pending.ticket) {
          setStep('profile');
        } else if (pending.awaitingVerification && pendingIdentifier) {
          setStep('verify');
        } else {
          setStep('account');
        }
        setBooting(false);
        return;
      }

      if (suppressSessionBootRef.current) {
        suppressSessionBootRef.current = false;
        setBooting(false);
        return;
      }

      const session = await get<OnboardingSession | null>('/onboarding/session').catch(() => null);
      if (!active) return;

      if (session?.completedAt) {
        navigate(getHomePathForRole(user.role), { replace: true });
        return;
      }

      const draft = session?.draft && typeof session.draft === 'object'
        ? (session.draft as Record<string, unknown>)
        : {};
      const mergedName = typeof draft.name === 'string' && draft.name.trim()
        ? draft.name
        : (pending.name || user.name || '');
      const mergedGrade = parseOnboardingGradeLevel(draft.gradeLevel ?? pending.gradeLevel);
      const mergedSchool = readDraftString(draft, pending.schoolName, 'schoolName');
      const mergedStream = parseStudentStream(draft.stream ?? pending.stream);
      const mergedPromo = readDraftString(draft, pending.promoCode, 'promoCode');
      const mergedRole = draft.role === 'TEACHER' || draft.role === 'STUDENT'
        ? (draft.role as OnboardingRole)
        : normalizeRole(pending.role);
      setName(mergedName);
      setGradeLevel(mergedGrade);
      setSchoolName(mergedSchool);
      setStream(mergedStream);
      setPromoCode(mergedPromo);
      setRole(mergedRole);

      const profileComplete = !looksLikeMissingName(mergedName) && !!mergedGrade && !!mergedSchool.trim();
      const pickedRole = draft.role === 'STUDENT' || draft.role === 'TEACHER';
      if (!profileComplete) {
        setStep('profile');
      } else if (schoolMode && (session?.currentStep === 'role' || !pickedRole)) {
        setStep('role');
      } else if ((schoolMode ? mergedRole : 'STUDENT') === 'STUDENT' && needsSeniorStream(mergedGrade) && !mergedStream) {
        setStep('stream');
      } else if (schoolMode && mergedRole === 'TEACHER') {
        setStep('role');
      } else {
        setStep('promo');
      }
      setBooting(false);
    };

    void boot();
    return () => {
      active = false;
    };
  }, [navigate, ready, schoolMode, user]);

  useEffect(() => {
    if (booting || !ready) return;
    track('onboarding.step.view', {
      step,
      entryPoint: params.get('from') ?? loadPendingDraft().entryPoint ?? 'email',
      resume: params.get('resume') === '1',
      authenticated: !!user,
      schoolMode,
    });
  }, [booting, params, ready, schoolMode, step, user]);

  async function persistSession(partial: { currentStep?: string; screensViewed?: string[]; draft?: Record<string, unknown> }) {
    if (!tokens.get()) return;
    try {
      await patch('/onboarding/session', {
        entryPoint: params.get('from') ?? loadPendingDraft().entryPoint ?? 'email',
        ...partial,
      });
    } catch (error) {
      if (isMissingOnboardingRoute(error)) return;
      throw error;
    }
  }

  function studentDraft(extra?: Record<string, unknown>) {
    return {
      name: name.trim(),
      gradeLevel: gradeLevel || null,
      schoolName: schoolName.trim() || null,
      stream: stream || null,
      promoCode: promoCode.trim() || null,
      language: flowLang,
      ...(schoolMode ? {} : { role: 'STUDENT' as const }),
      ...extra,
    };
  }

  async function completeOnboarding(
    nextRole: OnboardingRole,
    nextName: string,
    extras?: { promoCode?: string | null },
  ) {
    const code = extras && 'promoCode' in extras ? (extras.promoCode ?? '') : promoCode.trim();
    const payload: Record<string, unknown> = {
      name: nextName.trim(),
      role: nextRole,
      language: flowLang,
    };
    if (nextRole === 'STUDENT') {
      payload.gradeLevel = gradeLevel;
      payload.schoolName = schoolName.trim();
      if (needsSeniorStream(gradeLevel) && stream) payload.stream = stream;
      if (code) payload.promoCode = code;
    }
    try {
      await post('/onboarding/complete', payload);
      return;
    } catch (error) {
      if (!isMissingOnboardingRoute(error)) throw error;
    }
    await patch('/users/me', {
      name: nextName.trim(),
      role: nextRole,
      ...(nextRole === 'STUDENT' && gradeLevel ? { gradeLevel } : {}),
    });
  }

  async function finishAndEnter(nextRole: OnboardingRole, extras?: { promoCode?: string | null }) {
    const nextName = name.trim() || user?.name || '';
    if (!nextName) {
      setStep('profile');
      throw new Error('Please enter your name.');
    }
    if (nextRole === 'STUDENT') {
      if (!gradeLevel) {
        setStep('profile');
        throw new Error('Please choose your class.');
      }
      if (!schoolName.trim()) {
        setStep('profile');
        throw new Error('Please enter your school name.');
      }
      if (needsSeniorStream(gradeLevel) && !stream) {
        setStep('stream');
        throw new Error('Please pick your stream.');
      }
    }
    const code = extras && 'promoCode' in extras ? (extras.promoCode ?? '') : promoCode.trim();
    track('onboarding.step.complete', { step, role: nextRole });
    savePendingDraft({
      role: nextRole,
      name: nextName,
      language: flowLang,
      gradeLevel: gradeLevel || undefined,
      schoolName: schoolName.trim() || undefined,
      stream: stream || undefined,
      promoCode: code || undefined,
    });
    await completeOnboarding(nextRole, nextName, extras);
    if (nextRole === 'STUDENT') {
      markWhatsAppAfterSignup();
    }
    track('onboarding.complete', { role: nextRole, language: flowLang });
    clearPendingDraft();
    clearSchoolOnboardingMode();
    localStorage.setItem('mathema.lang', flowLang);
    const access = tokens.get();
    const refresh = tokens.getRefresh();
    if (access && refresh) {
      await establishSession(access, refresh);
    }
    navigate(
      nextRole === 'TEACHER' ? '/app/teacher' : individualStudyPath(gradeLevel),
      { replace: true },
    );
  }

  const stepHero =
    step === 'verify'
      ? {
          title: 'Verify your email',
          subtitle: `Enter the 6-digit code we sent to ${maskIdentifier('email', identifier)}.`,
        }
      : step === 'profile'
        ? { title: 'Your details', subtitle: 'Tell us who you are at school.' }
        : step === 'stream'
          ? { title: 'Pick your stream', subtitle: 'This helps us show the right subjects.' }
          : step === 'promo'
            ? { title: 'Have a promo code?', subtitle: 'Optional — you can skip this.' }
            : { title: 'How will you use Vedora?', subtitle: 'Choose the account type.' };

  if (!ready || booting) return <AuthLoadingScreen />;

  if (!user && step === 'account') {
    return (
      <AuthLanding
        tab="signup"
        onTabChange={(tab) => {
          if (tab === 'signin') navigate('/login');
        }}
        onSignupOtpSent={() => {
          const pending = loadPendingDraft();
          setIdentifier(pending.email || identifier);
          setStep('verify');
        }}
      />
    );
  }

  return (
    <VedoraAuthPage heroSubtitle={stepHero.subtitle} heroTitle={stepHero.title}>
      {step === 'verify' && (
        <VerifyStep
          identifier={identifier}
          onBack={() => {
            savePendingDraft({ awaitingVerification: false, ticket: undefined });
            setTicket('');
            setStep('account');
          }}
          onResend={async () => {
            await post('/auth/request-signup-otp', buildIdentifierPayload('email', identifier));
            track('onboarding.identifier.otp_resent', { channel: 'email' });
          }}
          onVerify={async (code) => {
            const payload = buildIdentifierPayload('email', identifier);
            const result = await post<{ ok: boolean; ticket: string }>('/auth/verify-signup-otp', {
              ...payload,
              code,
            });
            track('onboarding.identifier.verified', { channel: 'email' });
            setTicket(result.ticket);
            savePendingDraft({
              ...payload,
              channel: 'email',
              ticket: result.ticket,
              awaitingVerification: false,
            });
            setStep('profile');
          }}
        />
      )}

      {step === 'profile' && (
        <ProfileStep
          confirmPassword={confirmPassword}
          gradeLevel={gradeLevel}
          name={name}
          needsPassword={needsPassword}
          password={password}
          schoolName={schoolName}
          showPassword={showPassword}
          onBack={user ? undefined : () => setStep('verify')}
          onConfirmChange={setConfirmPassword}
          onGradeChange={setGradeLevel}
          onNameChange={setName}
          onPasswordChange={setPassword}
          onSchoolChange={setSchoolName}
          onToggleShow={() => setShowPassword((value) => !value)}
          onNext={async () => {
            const nextName = name.trim();
            if (!nextName) throw new Error('Please enter your name.');
            if (needsPassword) {
              if (password.length < 8) throw new Error('Password must be at least 8 characters.');
              if (password !== confirmPassword) throw new Error('Passwords do not match.');
            }
            if (!gradeLevel) throw new Error('Please choose your class.');
            if (!schoolName.trim()) throw new Error('Please enter your school name.');

            savePendingDraft({
              name: nextName,
              gradeLevel,
              schoolName: schoolName.trim(),
            });

            if (needsPassword) {
              const currentTicket = ticket || loadPendingDraft().ticket;
              if (!currentTicket) throw new Error('Signup session expired — verify again.');
              const result = await post<{ accessToken: string; refreshToken: string }>('/auth/finish-signup', {
                ticket: currentTicket,
                name: nextName,
                password,
              });
              track('onboarding.account.created', { method: 'email' });
              suppressSessionBootRef.current = true;
              await establishSession(result.accessToken, result.refreshToken);
              savePendingDraft({
                awaitingVerification: false,
                ticket: undefined,
                name: nextName,
                gradeLevel,
                schoolName: schoolName.trim(),
              });
            }

            const onward = schoolMode ? 'role' : needsSeniorStream(gradeLevel) ? 'stream' : 'promo';
            await persistSession({
              currentStep: onward,
              screensViewed: ['profile', onward],
              draft: studentDraft({ name: nextName, gradeLevel, schoolName: schoolName.trim() }),
            });
            setStep(onward);
          }}
        />
      )}

      {step === 'role' && (
        <RoleStep
          ctaLabel={role === 'TEACHER' ? 'Open Vedora' : 'Continue'}
          role={role}
          onBack={user && params.get('from') === 'google' ? undefined : () => setStep('profile')}
          onChange={setRole}
          onNext={async () => {
            const nextName = name.trim() || user?.name || '';
            if (!nextName) {
              setStep('profile');
              throw new Error('Please enter your name.');
            }
            track('onboarding.step.complete', { step: 'role', role });
            savePendingDraft({ role, name: nextName, language: flowLang });
            if (role === 'TEACHER') {
              await finishAndEnter('TEACHER');
              return;
            }
            const onward = needsSeniorStream(gradeLevel) ? 'stream' : 'promo';
            await persistSession({
              currentStep: onward,
              screensViewed: ['role', onward],
              draft: studentDraft({ role: 'STUDENT' }),
            });
            setStep(onward);
          }}
        />
      )}

      {step === 'stream' && (
        <StreamStep
          stream={stream}
          onBack={() => setStep(schoolMode ? 'role' : 'profile')}
          onChange={setStream}
          onNext={async () => {
            if (!stream) throw new Error('Please pick your stream.');
            savePendingDraft({ stream });
            await persistSession({
              currentStep: 'promo',
              screensViewed: ['stream', 'promo'],
              draft: studentDraft({ stream }),
            });
            setStep('promo');
          }}
        />
      )}

      {step === 'promo' && (
        <PromoStep
          promoCode={promoCode}
          onBack={() => setStep(needsSeniorStream(gradeLevel) ? 'stream' : schoolMode ? 'role' : 'profile')}
          onChange={setPromoCode}
          onContinue={async () => {
            savePendingDraft({ promoCode: promoCode.trim() || undefined });
            await persistSession({
              currentStep: 'promo',
              screensViewed: ['promo'],
              draft: studentDraft(),
            });
            await finishAndEnter('STUDENT');
          }}
          onSkip={async () => {
            setPromoCode('');
            savePendingDraft({ promoCode: undefined });
            await persistSession({
              currentStep: 'promo',
              screensViewed: ['promo'],
              draft: studentDraft({ promoCode: null }),
            });
            await finishAndEnter('STUDENT', { promoCode: null });
          }}
        />
      )}
    </VedoraAuthPage>
  );
}

function VerifyStep({
  identifier,
  onBack,
  onVerify,
  onResend,
}: {
  identifier: string;
  onBack: () => void;
  onVerify: (code: string) => Promise<void>;
  onResend: () => Promise<void>;
}) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [resending, setResending] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  return (
    <>
      <div className="vedora-gate__top">
        <VedoraBrand />
        <VedoraBackButton onClick={onBack}>Change email</VedoraBackButton>
        <VedoraHeading
          subtitle={`Enter the 6-digit code we sent to ${maskIdentifier('email', identifier)}.`}
          title="Verify your email"
        />
      </div>
      <VedoraForm
        onSubmit={async (event) => {
          event.preventDefault();
          setErr(null);
          setInfo(null);
          setBusy(true);
          try {
            await onVerify(code);
          } catch (error: any) {
            setErr(apiErrorMessage(error, 'Verification failed'));
          } finally {
            setBusy(false);
          }
        }}
      >
        <VedoraField label="Verification code">
          <input
            autoComplete="one-time-code"
            inputMode="numeric"
            maxLength={6}
            onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
            placeholder="123456"
            type="text"
            value={code}
          />
        </VedoraField>
        <VedoraError>{err}</VedoraError>
        <VedoraInfo>{info}</VedoraInfo>
        <VedoraCta busy={busy} disabled={code.length !== 6}>
          {busy ? 'Verifying…' : 'Verify code'}
        </VedoraCta>
        <div className="vedora-gate__alt">
          <VedoraTextLink
            onClick={async () => {
              if (resending || cooldown > 0) return;
              setErr(null);
              setInfo(null);
              setResending(true);
              try {
                await onResend();
                setCooldown(45);
                setInfo('A new code was sent.');
              } catch (error: any) {
                setErr(apiErrorMessage(error, 'Could not resend code'));
              } finally {
                setResending(false);
              }
            }}
          >
            {cooldown > 0 ? `Resend code (${cooldown}s)` : 'Resend code'}
          </VedoraTextLink>
        </div>
        <VedoraFootnote>
          Already have an account? <VedoraTextLink to="/login">Sign in</VedoraTextLink>
        </VedoraFootnote>
      </VedoraForm>
    </>
  );
}

function ProfileStep({
  name,
  password,
  confirmPassword,
  showPassword,
  needsPassword,
  gradeLevel,
  schoolName,
  onNameChange,
  onPasswordChange,
  onConfirmChange,
  onToggleShow,
  onGradeChange,
  onSchoolChange,
  onBack,
  onNext,
}: {
  name: string;
  password: string;
  confirmPassword: string;
  showPassword: boolean;
  needsPassword: boolean;
  gradeLevel: OnboardingGradeLevel | '';
  schoolName: string;
  onNameChange: (value: string) => void;
  onPasswordChange: (value: string) => void;
  onConfirmChange: (value: string) => void;
  onToggleShow: () => void;
  onGradeChange: (value: OnboardingGradeLevel) => void;
  onSchoolChange: (value: string) => void;
  onBack?: () => void;
  onNext: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  return (
    <>
      <div className="vedora-gate__top">
        <VedoraBrand />
        {onBack ? <VedoraBackButton onClick={onBack} /> : null}
        <VedoraHeading subtitle="Tell us who you are at school." title="Your details" />
      </div>
      <VedoraForm
        onSubmit={async (event) => {
          event.preventDefault();
          setErr(null);
          setBusy(true);
          try {
            await onNext();
          } catch (error: any) {
            setErr(apiErrorMessage(error, 'Could not save your details'));
          } finally {
            setBusy(false);
          }
        }}
      >
        <VedoraField label="Your name">
          <input
            autoComplete="name"
            onChange={(event) => onNameChange(event.target.value)}
            placeholder="Your full name"
            type="text"
            value={name}
          />
        </VedoraField>
        {needsPassword ? (
          <>
            <VedoraField label="Password">
              <PasswordInput
                autoComplete="new-password"
                onChange={onPasswordChange}
                onToggle={onToggleShow}
                placeholder="At least 8 characters"
                shown={showPassword}
                value={password}
              />
            </VedoraField>
            <VedoraField label="Confirm password">
              <input
                autoComplete="new-password"
                onChange={(event) => onConfirmChange(event.target.value)}
                placeholder="Re-enter password"
                type={showPassword ? 'text' : 'password'}
                value={confirmPassword}
              />
            </VedoraField>
          </>
        ) : null}
        <VedoraField label="Class">
          <div className="vedora-gate__chips">
            {ONBOARDING_GRADE_LEVELS.map((level) => {
              const selected = gradeLevel === level;
              return (
                <button
                  className={`vedora-gate__chip${selected ? ' is-selected' : ''}`}
                  disabled={busy}
                  key={level}
                  onClick={() => onGradeChange(level)}
                  type="button"
                >
                  {ONBOARDING_GRADE_LABELS[level]}
                </button>
              );
            })}
          </div>
        </VedoraField>
        <VedoraField label="School name">
          <input
            autoComplete="organization"
            onChange={(event) => onSchoolChange(event.target.value)}
            placeholder="Your school"
            type="text"
            value={schoolName}
          />
        </VedoraField>
        <VedoraError>{err}</VedoraError>
        <VedoraCta busy={busy}>{busy ? 'Saving…' : 'Continue'}</VedoraCta>
      </VedoraForm>
    </>
  );
}

function StreamStep({
  stream,
  onChange,
  onBack,
  onNext,
}: {
  stream: StudentStream | '';
  onChange: (value: StudentStream) => void;
  onBack: () => void;
  onNext: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  return (
    <>
      <div className="vedora-gate__top">
        <VedoraBrand />
        <VedoraBackButton onClick={onBack} />
        <VedoraHeading subtitle="This helps us show the right subjects." title="Pick your stream" />
      </div>
      <VedoraForm
        onSubmit={async (event) => {
          event.preventDefault();
          if (!stream) {
            setErr('Please pick your stream.');
            return;
          }
          setErr(null);
          setBusy(true);
          try {
            await onNext();
          } catch (error: any) {
            setErr(apiErrorMessage(error, 'Could not save your stream'));
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="vedora-gate__options">
          {STUDENT_STREAM_OPTIONS.map((option) => {
            const selected = stream === option.id;
            return (
              <button
                className={`vedora-gate__option${selected ? ' is-selected' : ''}`}
                disabled={busy}
                key={option.id}
                onClick={() => onChange(option.id)}
                type="button"
              >
                <span>
                  <strong>{option.label}</strong>
                  <span>{option.sub}</span>
                </span>
              </button>
            );
          })}
        </div>
        <VedoraError>{err}</VedoraError>
        <VedoraCta busy={busy}>{busy ? 'Saving…' : 'Continue'}</VedoraCta>
      </VedoraForm>
    </>
  );
}

function PromoStep({
  promoCode,
  onChange,
  onBack,
  onContinue,
  onSkip,
}: {
  promoCode: string;
  onChange: (value: string) => void;
  onBack: () => void;
  onContinue: () => Promise<void>;
  onSkip: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  return (
    <>
      <div className="vedora-gate__top">
        <VedoraBrand />
        <VedoraBackButton onClick={onBack} />
        <VedoraHeading subtitle="Optional — you can skip this." title="Have a promo code?" />
      </div>
      <VedoraForm
        onSubmit={async (event) => {
          event.preventDefault();
          setErr(null);
          setBusy(true);
          try {
            await onContinue();
          } catch (error: any) {
            setErr(apiErrorMessage(error, 'Could not finish setup'));
          } finally {
            setBusy(false);
          }
        }}
      >
        <VedoraField label="Promo code">
          <input
            autoComplete="off"
            onChange={(event) => onChange(event.target.value)}
            placeholder="Enter code"
            type="text"
            value={promoCode}
          />
        </VedoraField>
        <VedoraError>{err}</VedoraError>
        <VedoraCta busy={busy}>{busy ? 'Saving…' : 'Continue'}</VedoraCta>
        <VedoraCta
          busy={busy}
          className="vedora-gate__cta--ghost"
          disabled={busy}
          type="button"
          onClick={async () => {
            setErr(null);
            setBusy(true);
            try {
              await onSkip();
            } catch (error: any) {
              setErr(apiErrorMessage(error, 'Could not finish setup'));
            } finally {
              setBusy(false);
            }
          }}
        >
          Skip
        </VedoraCta>
      </VedoraForm>
    </>
  );
}

function RoleStep({
  role,
  ctaLabel = 'Open Vedora',
  onChange,
  onBack,
  onNext,
}: {
  role: OnboardingRole;
  ctaLabel?: string;
  onChange: (value: OnboardingRole) => void;
  onBack?: () => void;
  onNext: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const options: Array<{ id: OnboardingRole; label: string; sub: string }> = [
    { id: 'STUDENT', label: 'Student', sub: 'Learn, practice, and track progress.' },
    { id: 'TEACHER', label: 'Teacher', sub: 'Create classes and follow student work.' },
  ];

  return (
    <>
      <div className="vedora-gate__top">
        <VedoraBrand />
        {onBack ? <VedoraBackButton onClick={onBack} /> : null}
        <VedoraHeading subtitle="Choose the account type." title="How will you use Vedora?" />
      </div>
      <VedoraForm
        onSubmit={async (event) => {
          event.preventDefault();
          setErr(null);
          setBusy(true);
          try {
            await onNext();
          } catch (error: any) {
            setErr(apiErrorMessage(error, 'Could not finish setup'));
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="vedora-gate__options">
          {options.map((option) => {
            const selected = role === option.id;
            return (
              <button
                className={`vedora-gate__option${selected ? ' is-selected' : ''}`}
                disabled={busy}
                key={option.id}
                onClick={() => onChange(option.id)}
                type="button"
              >
                <span>
                  <strong>{option.label}</strong>
                  <span>{option.sub}</span>
                </span>
              </button>
            );
          })}
        </div>
        <VedoraError>{err}</VedoraError>
        <VedoraCta busy={busy}>{busy ? 'Saving…' : ctaLabel}</VedoraCta>
      </VedoraForm>
    </>
  );
}
