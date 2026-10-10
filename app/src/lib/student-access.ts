import { useAuth } from '../context/AuthContext';
import type { Me } from './queries';

export type StudentAccessStatus = 'open' | 'trial' | 'complimentary' | 'read_only';

export function studentAccessFromMe(user: Me | null | undefined) {
  if (!user || user.role !== 'STUDENT') {
    return {
      status: 'open' as const,
      trialEndsAt: null as string | null,
      readOnly: false,
      showTrialDate: false,
    };
  }
  const status = user.access?.status ?? 'open';
  return {
    status,
    trialEndsAt: user.access?.trialEndsAt ?? null,
    readOnly: status === 'read_only',
    showTrialDate: status === 'trial',
  };
}

export function formatTrialEndDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  });
}

export function useStudentAccess() {
  const { user } = useAuth();
  return studentAccessFromMe(user);
}
