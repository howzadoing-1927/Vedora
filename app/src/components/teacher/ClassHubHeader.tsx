import { useMutation, useQueryClient } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import { regenerateClassJoinCode, updateTeacherClassBoard } from '../../lib/queries';
import CopyTextButton from '../CopyTextButton';
import TeacherErrorState from './TeacherErrorState';

type ClassHubHeaderProps = {
  classId: string;
  className: string;
  subjectLabel: string;
  board?: 'CBSE' | 'ICSE' | null;
  studentCount: number;
  joinCode?: string | null;
  joinCodeEnabled?: boolean;
};

export default function ClassHubHeader({
  classId,
  className,
  subjectLabel,
  board,
  studentCount,
  joinCode,
  joinCodeEnabled = true,
}: ClassHubHeaderProps) {
  const qc = useQueryClient();
  const saveBoard = useMutation({
    mutationFn: (next: 'CBSE' | 'ICSE') => updateTeacherClassBoard(classId, next),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['teacher-class', classId] });
      await qc.invalidateQueries({ queryKey: ['teacher-classes'] });
    },
  });
  const regenerate = useMutation({
    mutationFn: () => regenerateClassJoinCode(classId),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['teacher-class', classId] });
      await qc.invalidateQueries({ queryKey: ['teacher-classes'] });
    },
  });

  const code = joinCode?.trim().toUpperCase() || null;

  return (
    <header className="teacher-class-hub-header">
      <p className="teacher-class-hub-header__eyebrow">
        {subjectLabel}
        {' · '}
        <select
          aria-label="Board"
          value={board === 'ICSE' ? 'ICSE' : 'CBSE'}
          onChange={(event) => saveBoard.mutate(event.target.value as 'CBSE' | 'ICSE')}
        >
          <option value="CBSE">CBSE</option>
          <option value="ICSE">ICSE</option>
        </select>
      </p>

      <div className="teacher-class-hub-header__title-row">
        <h1>{className}</h1>
        {joinCodeEnabled === false ? (
          <span className="teacher-status-pill muted">Paused</span>
        ) : (
          <span className="teacher-status-pill success">Live</span>
        )}
      </div>

      <p className="teacher-class-hub-header__students teacher-muted">
        Students: {studentCount}
      </p>

      <div className="teacher-class-hub-header__join-row">
        <span className="teacher-class-hub-header__join-label">
          Join Code:{' '}
          <strong className="teacher-class-hub-header__code">{code ?? 'No class code yet'}</strong>
        </span>
        <div className="teacher-class-hub-header__actions">
          <CopyTextButton
            className="teacher-button secondary"
            disabled={!code}
            showIcon
            value={code ?? ''}
          />
          <button
            className="teacher-button ghost"
            disabled={regenerate.isPending}
            onClick={() => regenerate.mutate()}
            type="button"
          >
            <RefreshCw size={16} /> {code ? 'Regenerate' : 'Generate code'}
          </button>
        </div>
      </div>

      {saveBoard.error ? (
        <TeacherErrorState error={saveBoard.error} title="Could not change the board" />
      ) : null}
      {regenerate.error ? (
        <TeacherErrorState error={regenerate.error} title="Could not update class code" />
      ) : null}
    </header>
  );
}
