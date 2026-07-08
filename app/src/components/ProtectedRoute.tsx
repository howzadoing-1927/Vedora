import { useQuery } from '@tanstack/react-query';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { get } from '../lib/api';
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
    staleTime: 10 * 60_000,
    gcTime: 30 * 60_000,
  });

  if (!ready) return <FullPageMessage text={t('common.loading')} />;
  if (!user) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }
  if (session.isLoading && session.data === undefined) {
    return <FullPageMessage text={t('common.loading')} />;
  }
  if (session.isError) {
    return <FullPageMessage text="Could not load session. Please refresh." />;
  }
  if (session.data && !session.data.completedAt && session.data.currentStep !== 'done') {
    return <Navigate to="/onboarding?resume=1" replace />;
  }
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
