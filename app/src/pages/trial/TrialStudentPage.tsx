import { ChangeEvent, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { StudentGradingProgressModal } from '../../components/student/StudentGradingProgressModal';
import { StudentGradingReportPanel } from '../../components/student/StudentGradingReportPanel';
import { fetchTrialGradingResult, fetchTrialStudent, submitTrialStudent } from '../../lib/trial';
import '../../styles/student-shell.css';
import { TrialFrame } from './TrialHomePage';

const MAX_UPLOAD_SIZE_BYTES = 16 * 1024 * 1024;

export default function TrialStudentPage() {
  const { slot: slotParam = '' } = useParams();
  const slot = Number(slotParam);
  const qc = useQueryClient();
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [photos, setPhotos] = useState<File[]>([]);
  const [fileError, setFileError] = useState('');
  const [showGradingModal, setShowGradingModal] = useState(false);

  const detail = useQuery({
    queryKey: ['trial-student', slot],
    queryFn: () => fetchTrialStudent(slot),
    enabled: Number.isInteger(slot) && slot >= 1 && slot <= 10,
  });

  const submission = detail.data?.submission;
  const gradingInProgress = submission?.gradingStatus === 'QUEUED' || submission?.gradingStatus === 'PROCESSING';
  const released = Boolean(submission?.releasedToStudentAt);

  useEffect(() => {
    if (!gradingInProgress && !released) return undefined;
    const timer = window.setInterval(() => {
      void detail.refetch();
    }, 2000);
    return () => window.clearInterval(timer);
  }, [detail, gradingInProgress, released]);

  useEffect(() => {
    if (gradingInProgress) setShowGradingModal(true);
  }, [gradingInProgress]);

  const submit = useMutation({
    mutationFn: async () => {
      const form = new FormData();
      if (pdfFile) form.append('files', pdfFile);
      photos.forEach((photo, index) => form.append('files', photo, photo.name || `page-${index + 1}.jpg`));
      if (photos.length) form.append('pageNumbers', JSON.stringify(photos.map((_, index) => index + 1)));
      return submitTrialStudent(slot, form);
    },
    onSuccess: async () => {
      setShowGradingModal(true);
      await qc.invalidateQueries({ queryKey: ['trial-student', slot] });
      await qc.invalidateQueries({ queryKey: ['trial'] });
    },
  });

  const accept = (file: File) => {
    const ok = file.type === 'application/pdf'
      || file.type === 'image/png'
      || file.type === 'image/jpeg'
      || file.type === 'image/webp'
      || /\.(pdf|png|jpe?g|webp)$/i.test(file.name);
    if (!ok) return 'Upload PDF, PNG, JPG, or WEBP only.';
    if (file.size > MAX_UPLOAD_SIZE_BYTES) return 'File must be 16 MB or smaller.';
    return '';
  };

  const onPdf = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    event.target.value = '';
    if (!file) return;
    const error = accept(file);
    if (error || !(file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf'))) {
      setFileError(error || 'Upload one PDF only. For photos, use Take photo or Choose photos.');
      return;
    }
    setFileError('');
    setPhotos([]);
    setPdfFile(file);
  };

  const onPhotos = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    const error = files.map(accept).find(Boolean);
    if (error) {
      setFileError(error);
      return;
    }
    setFileError('');
    setPdfFile(null);
    setPhotos(files);
  };

  const data = detail.data;

  return (
    <TrialFrame>
      <p><Link className="trial-link" to="/app/trial/students">Back</Link></p>
      <h1>{data?.name ?? `Student ${slotParam}`}</h1>
      {data?.paperTitle ? <p className="trial-muted">{data.paperTitle}</p> : null}
      {!data?.uploadsOpen ? (
        <p className="trial-note">Checking opens after the paper’s answers are approved.</p>
      ) : (
        <>
          <div className="trial-upload">
            <label>
              Upload PDF
              <input accept="application/pdf,.pdf" hidden onChange={onPdf} type="file" />
            </label>
            <label>
              Take photo
              <input accept="image/*" capture="environment" hidden onChange={onPhotos} type="file" />
            </label>
            <label>
              Choose photos
              <input accept="image/png,image/jpeg,image/webp" hidden multiple onChange={onPhotos} type="file" />
            </label>
          </div>
          {pdfFile ? <p>{pdfFile.name}</p> : null}
          {photos.length ? <p>{photos.length} photo{photos.length === 1 ? '' : 's'} selected</p> : null}
          {fileError ? <p className="trial-error">{fileError}</p> : null}
          {submit.isError ? <p className="trial-error">Could not submit that answer sheet.</p> : null}
          <button
            className="trial-primary"
            disabled={submit.isPending || (!pdfFile && photos.length === 0)}
            onClick={() => submit.mutate()}
            type="button"
          >
            {submit.isPending ? 'Submitting…' : 'Submit'}
          </button>
        </>
      )}
      {data?.assignmentId ? (
        <div className="edvera-main-app trial-report">
          <div className="student-attempt-graded-report">
            <StudentGradingReportPanel
              assignmentId={data.assignmentId}
              classId={data.classId}
              compact
              fetchResult={(style) => fetchTrialGradingResult(slot, style)}
              gradingError={submission?.gradingError}
              gradingStatus={submission?.gradingStatus}
              onReopenGradingProgress={() => setShowGradingModal(true)}
              released={released}
            />
          </div>
        </div>
      ) : null}
      <StudentGradingProgressModal
        gradingError={submission?.gradingError}
        gradingProgress={submission?.gradingProgress}
        gradingStatus={submission?.gradingStatus}
        onContinueInBackground={() => setShowGradingModal(false)}
        open={showGradingModal && (gradingInProgress || submit.isSuccess)}
        questionCount={submission?.gradingProgress?.totalCount ?? null}
        released={released}
      />
    </TrialFrame>
  );
}
