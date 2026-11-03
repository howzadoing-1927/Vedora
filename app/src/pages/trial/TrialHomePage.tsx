import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../../context/AuthContext';
import { fetchTrial } from '../../lib/trial';
import '../../styles/trial.css';

export function TrialFrame({ children }: { children: ReactNode }) {
  const { logout } = useAuth();
  return (
    <div className="trial-page">
      <header className="trial-bar">
        <strong>Vedora checking</strong>
        <button type="button" onClick={() => void logout()}>Log out</button>
      </header>
      <main className="trial-main">{children}</main>
    </div>
  );
}

export default function TrialHomePage() {
  const trial = useQuery({ queryKey: ['trial'], queryFn: fetchTrial });
  const paper = trial.data?.paper;

  return (
    <TrialFrame>
      <h1>Question paper</h1>
      {trial.isLoading ? <p className="trial-muted">Loading…</p> : null}
      {trial.isError ? <p className="trial-error">Could not open the trial.</p> : null}
      {trial.data && !paper ? (
        <div className="trial-card">
          <h2>Paper not added yet</h2>
          <p className="trial-muted">The question paper will show here after it is added. Student checking stays closed until its answers are approved.</p>
        </div>
      ) : null}
      {paper ? (
        <Link className="trial-card" to="/app/trial/paper">
          <h2>{paper.title}</h2>
          <p className="trial-muted">{paper.fileName || 'Open the question paper'}</p>
        </Link>
      ) : null}
    </TrialFrame>
  );
}
