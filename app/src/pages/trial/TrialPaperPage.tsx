import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { TrialFrame } from './TrialHomePage';
import { fetchTrial } from '../../lib/trial';

export default function TrialPaperPage() {
  const trial = useQuery({ queryKey: ['trial'], queryFn: fetchTrial });
  const paper = trial.data?.paper;

  return (
    <TrialFrame>
      <p><Link className="trial-link" to="/app/trial">Back</Link></p>
      {!paper ? (
        <p className="trial-muted">The question paper is not on this page yet.</p>
      ) : (
        <>
          <h1>{paper.title}</h1>
          <iframe className="trial-pdf" src={paper.fileUrl} title={paper.title} />
          <div className="trial-actions">
            <Link to="/app/trial/students">Next</Link>
          </div>
        </>
      )}
    </TrialFrame>
  );
}
