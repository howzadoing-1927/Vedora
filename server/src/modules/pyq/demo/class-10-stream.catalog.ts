import type { StudentGradingReport } from '../../assignment-grading/grading-summary.builder';
import reports from './class-10-stream.reports.json';

export const CLASS_10_STREAM_QUESTION_ID = 'a82ec3c9-5948-5cf5-bf70-9da66bfad346';

export type PyqDemoSample = {
  id: string;
  label: string;
  thumbnailUrl: string;
};

export type PyqDemoCatalog = {
  classLevel: '10';
  questionId: string;
  title: string;
  samples: PyqDemoSample[];
};

export const CLASS_10_STREAM_DEMO: PyqDemoCatalog = {
  classLevel: '10',
  questionId: CLASS_10_STREAM_QUESTION_ID,
  title: 'Sample question',
  samples: [
    { id: 'a', label: 'Attempt A', thumbnailUrl: '/study-demo/a.jpg' },
    { id: 'b', label: 'Attempt B', thumbnailUrl: '/study-demo/b.jpg' },
  ],
};

type CachedReports = Record<string, StudentGradingReport | null>;

export function demoCatalogForClass(classLevel: string): PyqDemoCatalog | null {
  return classLevel === '10' ? CLASS_10_STREAM_DEMO : null;
}

export function demoSample(classLevel: string, sampleId: string): PyqDemoSample | null {
  return demoCatalogForClass(classLevel)?.samples.find((sample) => sample.id === sampleId) ?? null;
}

export function cachedDemoReport(sampleId: string): StudentGradingReport | null {
  const report = (reports as CachedReports)[sampleId];
  return report ?? null;
}

export const CLASS_10_STREAM_REPORTS_FILE = 'class-10-stream.reports.json';
