import { useQuery } from '@tanstack/react-query';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { isTrialAccount } from '../lib/trial-account';
import { get, tokens } from '../lib/api';
import { useT } from '../lib/i18n';

type OnboardingSession = {
  currentStep: string;
  completedAt: string | null;
};

export default function ProtectedRoute({ children }: { children: JSX.Element }) {
  const { user, ready } = useAuth();
  const { t } = useT();
  const location = useLocation();
  const session = useQuery({
    queryKey: ['onboarding-session-guard'],
    queryFn: () => get<OnboardingSession | null>('/onboarding/session'),
    enabled: !!user,
  });

  if (!ready) return <FullPageMessage text={t('common.loading')} />;
  if (!user) {
    if (tokens.get()) return <FullPageMessage text={t('common.loading')} />;
    return <Navigate to="/login" replace state={{ from: location }} />;
  }
  if (session.isLoading) return <FullPageMessage text={t('common.loading')} />;
  if (isTrialAccount(user.email) && !location.pathname.startsWith('/app/trial')) {
    return <Navigate to="/app/trial" replace />;
  }
  if (user.role === 'PRINCIPAL') return children;
  if (session.data && !session.data.completedAt && session.data.currentStep !== 'done') {
    return <Navigate to="/onboarding?resume=1" replace />;
  }
  const needsBoard = user.role === 'STUDENT' && !user.board;
  const onBoardStep = location.pathname === '/app/board';
  if (needsBoard && !onBoardStep) return <Navigate to="/app/board" replace />;
  if (!needsBoard && onBoardStep) return <Navigate to="/app" replace />;
  return children;
}

function FullPageMessage({ text }: { text: string }) {
  return (
    <div style={{
      minHeight: '100vh', display: 'flex', alignItems: 'center',
      justifyContent: 'center', color: '#5C6B85', backgroundColor: '#EFEBDF',
      fontFamily: '"Pretendard", -apple-system, sans-serif',
    }}>{text}</div>
  );
}
