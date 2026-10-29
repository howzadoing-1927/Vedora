import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ClipboardList, FileText, Home, Library, Settings, Sparkles } from 'lucide-react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { fetchMe } from '../../lib/queries';
import {
  classNumberFromGrade,
  VEDORA_CLASSROOM_ID,
  vedoraPracticePath,
  vedoraSubjectFromPath,
} from '../../lib/student-onboarding';

type ClassTabId = 'dashboard' | 'homework' | 'library' | 'pyqs' | 'personalized';

const classTabs: Array<{
  id: ClassTabId;
  label: string;
  segment: string;
  icon: typeof Home;
}> = [
  { id: 'dashboard', label: 'Dashboard', segment: '', icon: Home },
  { id: 'homework', label: 'Homework', segment: 'homework', icon: ClipboardList },
  { id: 'library', label: 'Library', segment: 'notes', icon: Library },
];

const vedoraTabs: Array<{
  id: ClassTabId;
  label: string;
  section?: 'pyqs' | 'personalized';
  icon: typeof Home;
}> = [
  { id: 'dashboard', label: 'Dashboard', icon: Home },
  { id: 'pyqs', label: 'Previous year questions', section: 'pyqs', icon: FileText },
  { id: 'personalized', label: 'Personalized practice', section: 'personalized', icon: Sparkles },
];

function resolveActiveTab(pathname: string, classId: string): ClassTabId {
  const base = `/app/classes/${classId}`;
  if (pathname.startsWith(`${base}/homework`)) return 'homework';
  if (pathname.startsWith(`${base}/notes`)) return 'library';
  if (pathname === base || pathname.startsWith(`${base}/`)) return 'dashboard';
  return 'dashboard';
}

export function ClassSidebar() {
  const navigate = useNavigate();
  const location = useLocation();
  const { classId = '' } = useParams();
  const isVedora = classId === VEDORA_CLASSROOM_ID;
  const me = useQuery({ queryKey: ['me'], queryFn: fetchMe, enabled: isVedora });
  const classLevel = classNumberFromGrade(me.data?.gradeLevel);
  const boardPractice = classLevel === '10' || classLevel === '12';
  const classNinePractice = classLevel === '9';
  const active: ClassTabId = isVedora
    ? 'dashboard'
    : resolveActiveTab(location.pathname, classId);
  const isSettingsRoute = location.pathname.startsWith('/app/me');

  const items = isVedora
    ? vedoraTabs.map((tab) => {
      const closed = Boolean(tab.section) && me.isFetched && !boardPractice && !classNinePractice;
      return {
        id: tab.id,
        label: classNinePractice && tab.section === 'pyqs'
          ? 'Practice questions'
          : closed && tab.section === 'pyqs'
            ? 'Practice sessions'
            : tab.label,
        icon: tab.icon,
        disabled: closed,
        onClick: () => {
          if (closed || !tab.section) {
            if (!tab.section) navigate(`/app/classes/${VEDORA_CLASSROOM_ID}`);
            return;
          }
          if (classNinePractice) {
            const practiceSubject = vedoraSubjectFromPath(location.pathname);
            if (!practiceSubject) {
              navigate(`/app/classes/${VEDORA_CLASSROOM_ID}`);
              return;
            }
            navigate(vedoraPracticePath(me.data?.gradeLevel, tab.section, practiceSubject));
            return;
          }
          const subject = vedoraSubjectFromPath(location.pathname);
          if (classLevel === '12' && !subject) {
            navigate(`/app/classes/${VEDORA_CLASSROOM_ID}`);
            return;
          }
          navigate(vedoraPracticePath(me.data?.gradeLevel, tab.section, subject ?? 'maths'));
        },
      };
    })
    : classTabs.map((tab) => ({
      id: tab.id,
      label: tab.label,
      icon: tab.icon,
      disabled: false,
      onClick: () => {
        const suffix = tab.segment ? `/${tab.segment}` : '';
        navigate(`/app/classes/${classId}${suffix}`);
      },
    }));

  return (
    <>
      <aside className="stitch-classic-rail student-class-rail" aria-label="Class navigation">
        <button
          className="student-class-rail__back"
          onClick={() => navigate('/app')}
          type="button"
        >
          <ChevronLeft size={18} />
          <span>Back to classes</span>
        </button>

        <div className="stitch-classic-rail__items">
          {items.map((tab) => {
            const Icon = tab.icon;
            const isActive = tab.id === active && !isSettingsRoute;

            return (
              <button
                key={tab.id}
                className={cn(
                  'stitch-classic-rail__item',
                  isActive && 'stitch-classic-rail__item--active',
                  tab.disabled && 'stitch-classic-rail__item--closed',
                )}
                disabled={tab.disabled}
                onClick={tab.onClick}
                type="button"
              >
                <span className="stitch-classic-rail__item-icon">
                  <Icon size={22} strokeWidth={isActive ? 2.15 : 1.85} />
                </span>
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <div className="stitch-classic-rail__footer">
          <button
            className={cn('stitch-classic-rail__utility', isSettingsRoute && 'stitch-classic-rail__utility--active')}
            onClick={() => navigate('/app/me/settings')}
            type="button"
          >
            <Settings size={18} />
            <span>Settings</span>
          </button>
        </div>
      </aside>

      <nav className="stitch-mobile-nav student-class-mobile-nav" aria-label="Class navigation">
        {items.map((tab) => {
          const Icon = tab.icon;
          const isActive = tab.id === active && !isSettingsRoute;

          return (
            <button
              key={tab.id}
              className={cn(
                'stitch-mobile-nav__item',
                isActive && 'stitch-mobile-nav__item--active',
                tab.disabled && 'stitch-mobile-nav__item--closed',
              )}
              disabled={tab.disabled}
              onClick={tab.onClick}
              type="button"
            >
              <div className="stitch-mobile-nav__icon">
                <Icon size={16} strokeWidth={isActive ? 2.3 : 1.9} />
              </div>
              <div className="stitch-mobile-nav__copy">
                <span className="stitch-mobile-nav__label">{tab.label}</span>
              </div>
            </button>
          );
        })}
      </nav>
    </>
  );
}
