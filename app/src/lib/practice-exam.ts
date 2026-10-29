export type QuestionElapsed = Record<string, number>;

export type PracticeClock = {
  paperMs: number;
  questionMs: QuestionElapsed;
  activeQuestionId: string;
  tickingSince: number | null;
};

export type SavedPracticeClock = {
  elapsedMs: number;
  questionElapsed: QuestionElapsed;
  activeQuestionId: string | null;
};

export function formatPracticeClock(totalMs: number): string {
  const totalSeconds = Math.max(0, Math.floor(totalMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

export function initialPracticeClock(
  questionIds: string[],
  saved: SavedPracticeClock,
  now: number,
  running: boolean,
): PracticeClock {
  const active = saved.activeQuestionId && questionIds.includes(saved.activeQuestionId)
    ? saved.activeQuestionId
    : questionIds[0] ?? '';
  const questionMs: QuestionElapsed = {};
  for (const id of questionIds) {
    const value = saved.questionElapsed[id];
    questionMs[id] = typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;
  }
  return {
    paperMs: Number.isFinite(saved.elapsedMs) && saved.elapsedMs > 0 ? saved.elapsedMs : 0,
    questionMs,
    activeQuestionId: active,
    tickingSince: running && active ? now : null,
  };
}

export function displayedPracticeClock(clock: PracticeClock, now: number): {
  paperMs: number;
  questionMs: QuestionElapsed;
} {
  const extra = clock.tickingSince == null ? 0 : Math.max(0, now - clock.tickingSince);
  const questionMs = { ...clock.questionMs };
  if (clock.activeQuestionId) {
    questionMs[clock.activeQuestionId] = (questionMs[clock.activeQuestionId] ?? 0) + extra;
  }
  return { paperMs: clock.paperMs + extra, questionMs };
}

export function pausePracticeClock(clock: PracticeClock, now: number): PracticeClock {
  const shown = displayedPracticeClock(clock, now);
  return {
    paperMs: shown.paperMs,
    questionMs: shown.questionMs,
    activeQuestionId: clock.activeQuestionId,
    tickingSince: null,
  };
}

export function resumePracticeClock(clock: PracticeClock, now: number): PracticeClock {
  if (clock.tickingSince != null || !clock.activeQuestionId) return clock;
  return { ...clock, tickingSince: now };
}

export function selectPracticeQuestion(
  clock: PracticeClock,
  questionId: string,
  now: number,
  running: boolean,
): PracticeClock {
  const paused = pausePracticeClock(clock, now);
  return {
    ...paused,
    activeQuestionId: questionId,
    tickingSince: running ? now : null,
  };
}
