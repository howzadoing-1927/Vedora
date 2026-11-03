import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { TrialFrame } from './TrialHomePage';
import { fetchTrial } from '../../lib/trial';

export default function TrialStudentsPage() {
  const trial = useQuery({ queryKey: ['trial'], queryFn: fetchTrial });

  return (
    <TrialFrame>
      <p><Link className="trial-link" to={trial.data?.paper ? '/app/trial/paper' : '/app/trial'}>Back</Link></p>
      <h1>Students</h1>
      {!trial.data?.uploadsOpen ? (
        <p className="trial-note">Answer uploads open after the paper’s answers are approved.</p>
      ) : null}
      <div className="trial-list">
        {(trial.data?.students ?? []).map((student) => (
          <Link className="trial-student" key={student.id} to={`/app/trial/students/${student.slot}`}>
            <span>{student.name}</span>
            <span className="trial-muted">
              {student.released && student.marksScored != null
                ? `${student.marksScored}/${student.maxMarks ?? ''}`
                : student.submitted
                  ? 'Submitted'
                  : 'Not submitted'}
            </span>
          </Link>
        ))}
      </div>
    </TrialFrame>
  );
}
