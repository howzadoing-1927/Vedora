import { formatTrialEndDate, useStudentAccess } from '../../lib/student-access';
import './student-access.css';

export function StudentAccessBanner() {
  const { readOnly, showTrialDate, trialEndsAt } = useStudentAccess();

  if (showTrialDate && trialEndsAt) {
    return (
      <p className="student-access-note" role="status">
        {`Free access ends on ${formatTrialEndDate(trialEndsAt)}.`}
      </p>
    );
  }

  if (readOnly) {
    return (
      <div className="student-access-banner" role="status">
        Your free week is over. You can still look at classes, notes, and reports. New practice and
        submissions are paused.
      </div>
    );
  }

  return null;
}
