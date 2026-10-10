import { ArrowLeft, Flame } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { vedoraLogoUrl } from '@/lib/brandAssets';
import { fetchMe, fetchStreak } from '@/lib/queries';
import { getFirstName, getInitials } from '@/lib/user-name';

export function StudyIdentityHeader() {
  const navigate = useNavigate();
  const me = useQuery({ queryKey: ['me'], queryFn: fetchMe });
  const streak = useQuery({ queryKey: ['streak'], queryFn: fetchStreak });
  const firstName = getFirstName(me.data?.name, 'friend');
  const initials = getInitials(me.data?.name);
  const streakDays = streak.data?.days ?? 0;

  return (
    <header className="study-identity">
      <div className="study-identity__leading">
        <button className="study-identity__brand" onClick={() => navigate('/app')} type="button">
          <img
            alt=""
            aria-hidden="true"
            className="app-brand-logo"
            height={34}
            src={vedoraLogoUrl}
            width={34}
          />
          <span>Vedora</span>
        </button>
        <div className="study-identity__welcome">
          <span className="study-identity__welcome-text">{`Welcome back, ${firstName}`}</span>
          <div className="study-identity__streak" aria-label={`${streakDays} day streak`}>
            <Flame aria-hidden="true" size={18} />
            <span>{streakDays}</span>
          </div>
        </div>
      </div>
      <button
        aria-label="Open settings"
        className="study-identity__avatar"
        onClick={() => navigate('/app/me/settings')}
        type="button"
      >
        <span>{initials}</span>
      </button>
    </header>
  );
}

function backPhrase(label: string) {
  const destination = label === 'Maths' ? label : `${label.charAt(0).toLowerCase()}${label.slice(1)}`;
  return `Back to ${destination}`;
}

export function StudyBackButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <div className="study-area__nav">
      <img alt="Vedora" className="study-brand-mark" height={28} src={vedoraLogoUrl} width={28} />
      <button className="study-area__back" onClick={onClick} type="button">
        <ArrowLeft aria-hidden="true" size={18} />
        <span>{backPhrase(label)}</span>
      </button>
    </div>
  );
}
