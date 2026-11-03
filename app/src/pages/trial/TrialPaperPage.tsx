import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { TrialFrame } from './TrialHomePage';
import { fetchTrial } from '../../lib/trial';

function fileRequestPath(fileUrl: string) {
  const relative = fileUrl.startsWith('/uploads/')
    ? fileUrl.slice('/uploads/'.length)
    : fileUrl.replace(/^\/+/, '');
  return `/files/${relative}`;
}

export default function TrialPaperPage() {
  const trial = useQuery({ queryKey: ['trial'], queryFn: fetchTrial });
  const paper = trial.data?.paper;
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [pdfError, setPdfError] = useState(false);

  useEffect(() => {
    if (!paper?.fileUrl) return;
    let objectUrl = '';
    let cancelled = false;
    setPdfUrl(null);
    setPdfError(false);
    api.get(fileRequestPath(paper.fileUrl), { responseType: 'blob' })
      .then((response) => {
        const blob = response.data instanceof Blob
          ? response.data
          : new Blob([response.data], { type: 'application/pdf' });
        objectUrl = URL.createObjectURL(blob.type ? blob : new Blob([blob], { type: 'application/pdf' }));
        if (!cancelled) setPdfUrl(objectUrl);
      })
      .catch(() => {
        if (!cancelled) setPdfError(true);
      });
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [paper?.fileUrl]);

  return (
    <TrialFrame>
      <p><Link className="trial-link" to="/app/trial">Back</Link></p>
      {!paper ? (
        <p className="trial-muted">The question paper is not on this page yet.</p>
      ) : (
        <>
          <h1>{paper.title}</h1>
          {pdfUrl ? <iframe className="trial-pdf" src={pdfUrl} title={paper.title} /> : null}
          {!pdfUrl && !pdfError ? <p className="trial-muted">Opening the question paper…</p> : null}
          {pdfError ? <p className="trial-error">The question paper could not be opened.</p> : null}
          <div className="trial-actions">
            <Link to="/app/trial/students">Next</Link>
          </div>
        </>
      )}
    </TrialFrame>
  );
}
