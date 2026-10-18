import { useQuery } from '@tanstack/react-query';
import { ArrowRight, FileText, Sparkles } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { ClassLayout } from '../../components/student/ClassLayout';
import { fetchMe } from '../../lib/queries';
import { vedoraClassroomTitle, vedoraPracticePath } from '../../lib/student-onboarding';

const cards = [
  {
    key: 'pyqs',
    title: 'Previous year questions',
    subtitle: 'Year by year and chapter by chapter.',
    section: 'pyqs' as const,
    icon: FileText,
  },
  {
    key: 'personalized',
    title: 'Personalized practice',
    subtitle: 'Practice questions based on your mistakes.',
    section: 'personalized' as const,
    icon: Sparkles,
  },
];

export default function VedoraClassroomPage() {
  const navigate = useNavigate();
  const me = useQuery({ queryKey: ['me'], queryFn: fetchMe });
  const title = vedoraClassroomTitle(me.data?.gradeLevel);

  return (
    <ClassLayout>
      <div className="stitch-page stitch-dashboard-page student-class-page">
        <header className="stitch-page-header student-class-page__header">
          <span className="student-class-hub__eyebrow">Class dashboard</span>
          <h1>{title}</h1>
          <p>Maths</p>
        </header>

        <section className="student-class-dashboard-summary">
          {cards.map((card) => {
            const Icon = card.icon;
            return (
              <button
                key={card.key}
                className="stitch-feature-card student-class-dashboard-card"
                onClick={() => navigate(vedoraPracticePath(me.data?.gradeLevel, card.section))}
                type="button"
              >
                <div className="student-class-dashboard-card__icon">
                  <Icon size={22} />
                </div>
                <div className="student-class-dashboard-card__body">
                  <h3>{card.title}</h3>
                  <p>{card.subtitle}</p>
                </div>
                <ArrowRight size={16} />
              </button>
            );
          })}
        </section>
      </div>
    </ClassLayout>
  );
}
