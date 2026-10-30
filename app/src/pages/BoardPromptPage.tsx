import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { VedoraAuthPage, VedoraCta, VedoraError, VedoraForm, VedoraHeading } from '../components/auth/AuthGate';
import { useAuth } from '../context/AuthContext';
import { apiErrorMessage, patch, tokens } from '../lib/api';
import '../styles/onboarding.css';

export default function BoardPromptPage() {
  const navigate = useNavigate();
  const { establishSession } = useAuth();
  const [board, setBoard] = useState<'CBSE' | 'ICSE' | ''>('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <VedoraAuthPage center heroSubtitle="Your classroom follows the board you study." heroTitle="Which board are you in?">
      <div className="vedora-gate__top">
        <VedoraHeading subtitle="You only need to answer this once." title="Choose your board" />
      </div>
      <VedoraForm
        onSubmit={async (event) => {
          event.preventDefault();
          if (board !== 'CBSE' && board !== 'ICSE') {
            setError('Please choose your board.');
            return;
          }
          setBusy(true);
          setError(null);
          try {
            await patch('/users/me', { board });
            const access = tokens.get();
            const refresh = tokens.getRefresh();
            if (access && refresh) await establishSession(access, refresh);
            navigate('/app', { replace: true });
          } catch (err) {
            setError(apiErrorMessage(err));
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="vedora-gate__chips">
          {(['CBSE', 'ICSE'] as const).map((option) => (
            <button
              className={`vedora-gate__chip${board === option ? ' is-selected' : ''}`}
              disabled={busy}
              key={option}
              onClick={() => setBoard(option)}
              type="button"
            >
              {option}
            </button>
          ))}
        </div>
        <VedoraError>{error}</VedoraError>
        <VedoraCta busy={busy} disabled={!board}>
          {busy ? 'Saving…' : 'Continue'}
        </VedoraCta>
      </VedoraForm>
    </VedoraAuthPage>
  );
}
