import { useStudentAccess } from '../../lib/student-access';
import './student-access.css';

export function StudentAccessBanner() {
  const { readOnly } = useStudentAccess();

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
