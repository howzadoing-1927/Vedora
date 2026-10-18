import { useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AuthLanding, AuthLoadingScreen } from '../components/auth/AuthLanding';
import { getHomePathForRole, useAuth } from '../context/AuthContext';
import { tokens } from '../lib/api';
import { captureSchoolOnboardingFromSearch, isSchoolOnboardingEnabled } from '../lib/onboarding-mode';
import '../styles/auth.css';

export default function LoginPage() {
  const { user, ready } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  captureSchoolOnboardingFromSearch(params);
  const onboardingPath = isSchoolOnboardingEnabled() ? '/onboarding?mode=school' : '/onboarding';

  useEffect(() => {
    if (ready && user) navigate(getHomePathForRole(user.role), { replace: true });
  }, [ready, user, navigate]);

  if (!ready || (!user && tokens.get())) return <AuthLoadingScreen />;

  return (
    <AuthLanding
      tab="signin"
      onTabChange={(tab) => {
        if (tab === 'signup') navigate(onboardingPath);
      }}
      onSignupOtpSent={() => navigate(onboardingPath)}
    />
  );
}
