import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';

export function StudentOnlyRedirect({ children }: { children: ReactNode }) {
  const { user, ready } = useAuth();
  if (!ready) return null;
  if (user?.role === 'STUDENT') return <Navigate to="/app" replace />;
  return <>{children}</>;
}

export function StudentAwareScreen({
  student,
  fallback,
}: {
  student: ReactNode;
  fallback: ReactNode;
}) {
  const { user, ready } = useAuth();
  if (!ready) return <div className="student-class-page">Loading…</div>;
  if (user?.role === 'STUDENT') return <>{student}</>;
  return <>{fallback}</>;
}
