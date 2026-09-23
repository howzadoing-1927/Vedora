import StudentGradingReport from '../student/StudentGradingReport';
import StudentGradingReportHindi from '../student/StudentGradingReportHindi';
import type { StudentGradingResult } from '../../lib/queries';

type Report = NonNullable<StudentGradingResult['report']>;

export default function GradingResultCards({
  report,
  teacherNote,
  compact = false,
  paperLanguage = null,
}: {
  report: Report;
  teacherNote?: string | null;
  compact?: boolean;
  paperLanguage?: 'hi' | null;
}) {
  if (paperLanguage === 'hi') {
    return (
      <StudentGradingReportHindi
        compact={compact}
        report={report}
        showStudentAnswer="always"
        teacherNote={teacherNote}
      />
    );
  }

  return (
    <StudentGradingReport
      compact={compact}
      report={report}
      showStudentAnswer="always"
      teacherNote={teacherNote}
    />
  );
}
