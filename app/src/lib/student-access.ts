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

function calendarDay(date: Date) {
  return date.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

export function trialDaysRemaining(iso: string, now = new Date()) {
  const today = Date.parse(`${calendarDay(now)}T00:00:00Z`);
  const end = Date.parse(`${calendarDay(new Date(iso))}T00:00:00Z`);
  return Math.round((end - today) / 86_400_000);
}

export function formatTrialCountdown(iso: string, now = new Date()) {
  const days = trialDaysRemaining(iso, now);
  if (days <= 0) return 'Free access ends today';
  if (days === 1) return 'Free access ends in 1 day';
  return `Free access ends in ${days} days`;
}

export function useStudentAccess() {
  const { user } = useAuth();
  return studentAccessFromMe(user);
}
