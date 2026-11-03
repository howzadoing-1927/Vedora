import { get, post } from './api';
import type { FeedbackStyle } from './feedback-style';
import type { StudentGradingResult } from './queries';

export type TrialStudentSummary = {
  slot: number;
  id: string;
  name: string;
  submitted: boolean;
  gradingStatus: string | null;
  released: boolean;
  marksScored: number | null;
  maxMarks: number | null;
};

export type TrialOverview = {
  classId: string;
  ready: boolean;
  uploadsOpen: boolean;
  paper: {
    assignmentId: string;
    title: string;
    fileName: string | null;
    fileUrl: string;
    totalMarks: number | null;
    status: string;
  } | null;
  students: TrialStudentSummary[];
};

export type TrialStudentDetail = {
  slot: number;
  studentId: string;
  name: string;
  classId: string;
  assignmentId: string | null;
  uploadsOpen: boolean;
  paperTitle: string | null;
  submission: {
    id: string;
    status: string;
    gradingStatus: string;
    gradingProgress?: {
      node: string;
      label: string;
      markedCount?: number;
      totalCount?: number;
      startedAt: string;
    } | null;
    gradingError?: string | null;
    submittedAt: string | null;
    releasedToStudentAt: string | null;
    marksScored: number | null;
    maxMarks: number | null;
  } | null;
};

export const fetchTrial = () => get<TrialOverview>('/trial');
export const fetchTrialStudent = (slot: number) => get<TrialStudentDetail>(`/trial/students/${slot}`);
export const fetchTrialGradingResult = (slot: number, style: FeedbackStyle = 'en') =>
  get<StudentGradingResult>(`/trial/students/${slot}/grading-result`, { style }, { timeout: style === 'hinglish' ? 90_000 : undefined });
export const submitTrialStudent = (slot: number, body: FormData) =>
  post(`/trial/students/${slot}/submit`, body, { isMultipart: true, timeout: 120_000 });
