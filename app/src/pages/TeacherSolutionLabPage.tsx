import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useParams } from 'react-router-dom';
import CorrectorMathText from '../components/CorrectorMathText';
import SolutionLabBrowse from '../components/teacher/solution-lab/SolutionLabBrowse';
import CustomSelectQuestionCard from '../components/teacher/worksheet/CustomSelectQuestionCard';
import TeacherErrorState, { classLoadErrorAction } from '../components/teacher/TeacherErrorState';
import TeacherShell from '../components/teacher/TeacherShell';
import {
  discussSolutionLab,
  fetchSolutionLabPresets,
  fetchTeacherClass,
  solveSolutionLab,
  type KbBrowseQuestion,
  type SolutionLabPresetId,
  type SolutionLabSolveResult,
} from '../lib/queries';
import { gradeNumberFromLevel, kbSubject } from '../lib/subject';
import { deriveClassIdentity } from '../lib/teacherClassroom';
import type { QuickSectionQuestionType } from '../lib/worksheet/section-presets';
import '../styles/solution-lab.css';

const DEFAULT_OPENER =
  'Explain the concept {concept} in brief according to the class level {class_audience}. Build the background of the topic first and then explain how it was used in the question. After this ask what exactly the student wants a clarification in.';
const SECTION_MARKS: Record<QuickSectionQuestionType, number> = {
  mcq: 1,
  very_short: 2,
  short: 3,
  long: 5,
  case_study: 5,
};

type LabRun = SolutionLabSolveResult & { id: string };

type ChatMessage = { role: 'user' | 'assistant'; text: string };

function requestErrorMessage(error: unknown, fallback: string) {
  const response = (error as { response?: { data?: { error?: { message?: unknown }; message?: unknown } } })?.response?.data;
  const message = response?.error?.message ?? response?.message ?? (error as Error)?.message;
  if (Array.isArray(message)) return message.join(' ');
  return typeof message === 'string' && message.trim() ? message.trim() : fallback;
}

function openerFor(template: string, concept: string, classAudience: string) {
  const trimmed = template.trim() || DEFAULT_OPENER;
  const withConcept = trimmed.includes('{concept}') ? trimmed.replaceAll('{concept}', concept) : `${trimmed} ${concept}`.trim();
  return withConcept.replaceAll('{class_audience}', classAudience);
}

export default function TeacherSolutionLabPage() {
  const { classId = '' } = useParams();
  const classRoom = useQuery({
    queryKey: ['teacher-class', classId],
    queryFn: () => fetchTeacherClass(classId),
    enabled: !!classId,
  });
  const presetsQuery = useQuery({
    queryKey: ['solution-lab-presets', classId],
    queryFn: () => fetchSolutionLabPresets(classId),
    enabled: !!classId,
    retry: false,
  });

  const [basket, setBasket] = useState<KbBrowseQuestion[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [presetId, setPresetId] = useState<SolutionLabPresetId>('same-call');
  const [instructions, setInstructions] = useState('');
  const [instructionsDirty, setInstructionsDirty] = useState(false);
  const [loadedPresetId, setLoadedPresetId] = useState<string | null>(null);
  const [maxMarks, setMaxMarks] = useState(1);
  const runsKey = `solution-lab-runs:${classId}`;
  const [runs, setRuns] = useState<LabRun[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = sessionStorage.getItem(`solution-lab-runs:${classId}`);
      const parsed = raw ? JSON.parse(raw) as LabRun[] : [];
      return Array.isArray(parsed) ? parsed.slice(-20) : [];
    } catch {
      return [];
    }
  });
  const [currentRunId, setCurrentRunId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [opener, setOpener] = useState(DEFAULT_OPENER);
  const [showJson, setShowJson] = useState(false);

  useEffect(() => {
    try {
      sessionStorage.setItem(runsKey, JSON.stringify(runs.slice(-20)));
    } catch {
      // The lab still works if the browser refuses to store the run history.
    }
  }, [runs, runsKey]);

  const presets = presetsQuery.data?.presets ?? [];
  const selectedPreset = presets.find((preset) => preset.id === presetId) ?? presets[0];
  const active = basket.find((question) => question.id === activeId) ?? null;
  const currentRun = runs.find((run) => run.id === currentRunId) ?? null;
  const history = runs.filter((run) => run.questionId === activeId);

  if (selectedPreset && !instructionsDirty && loadedPresetId !== selectedPreset.id) {
    setLoadedPresetId(selectedPreset.id);
    setInstructions(selectedPreset.instructions);
    if (selectedPreset.id !== presetId) setPresetId(selectedPreset.id);
  }

  const selectedIds = useMemo(() => new Set(basket.map((question) => question.id)), [basket]);
  const pickedByType = useMemo(() => {
    const counts: Partial<Record<QuickSectionQuestionType, number>> = {};
    for (const question of basket) {
      counts[question.questionType] = (counts[question.questionType] ?? 0) + 1;
    }
    return counts;
  }, [basket]);

  const solve = useMutation({
    mutationFn: () =>
      solveSolutionLab(classId, {
        questionId: active!.id,
        preset: presetId,
        instructions,
        maxMarks,
      }),
    onSuccess: (result) => {
      const run: LabRun = { ...result, id: `${Date.now()}` };
      setRuns((current) => [...current, run].slice(-20));
      setCurrentRunId(run.id);
      setMessages([]);
      setDraft('');
    },
  });

  const chat = useMutation({
    mutationFn: (input: { messages: ChatMessage[]; tappedConcept?: string }) =>
      discussSolutionLab(classId, {
        questionText: currentRun!.questionText,
        solution: currentRun!.solution,
        finalAnswer: currentRun!.finalAnswer,
        keyIdea: currentRun!.keyIdea,
        concepts: currentRun!.concepts,
        tappedConcept: input.tappedConcept ?? null,
        messages: input.messages,
      }),
    onSuccess: (result, input) => {
      setMessages([...input.messages, { role: 'assistant', text: result.text || 'No reply.' }]);
    },
  });

  function showQuestion(question: KbBrowseQuestion | null) {
    setActiveId(question?.id ?? null);
    setMaxMarks(question ? SECTION_MARKS[question.questionType] ?? 3 : 1);
    const latest = question
      ? [...runs].reverse().find((run) => run.questionId === question.id) ?? null
      : null;
    setCurrentRunId(latest?.id ?? null);
    setMessages([]);
    setDraft('');
  }

  function toggleQuestion(question: KbBrowseQuestion) {
    const exists = basket.some((item) => item.id === question.id);
    if (exists) {
      const next = basket.filter((item) => item.id !== question.id);
      setBasket(next);
      if (activeId === question.id) showQuestion(next[0] ?? null);
      return;
    }
    setBasket((current) => [...current, question]);
    showQuestion(question);
  }

  function choosePreset(id: SolutionLabPresetId) {
    setPresetId(id);
    setInstructionsDirty(false);
    setLoadedPresetId(id);
    const preset = presets.find((item) => item.id === id);
    if (preset) setInstructions(preset.instructions);
  }

  function sendMessage(text: string, tappedConcept?: string) {
    const trimmed = text.trim();
    if (!trimmed || !currentRun || chat.isPending) return;
    const nextMessages: ChatMessage[] = [...messages, { role: 'user', text: trimmed }];
    setMessages(nextMessages);
    setDraft('');
    chat.mutate({ messages: nextMessages, tappedConcept });
  }

  if (classRoom.error) {
    return (
      <TeacherShell backLabel="Class" backTo={`/app/teacher/classes/${classId}`} title="Solution lab">
        <TeacherErrorState
          error={classRoom.error}
          title="Class could not load"
          action={classLoadErrorAction(classRoom.error, () => void classRoom.refetch())}
        />
      </TeacherShell>
    );
  }

  const identity = classRoom.data ? deriveClassIdentity(classRoom.data) : null;
  const classLevel = String(gradeNumberFromLevel(classRoom.data?.gradeLevel) ?? 10);
  const classAudience = `Class ${classLevel} (NCERT) students`;
  const subject = kbSubject(classRoom.data?.subject);

  return (
    <TeacherShell
      backLabel={identity?.className ?? 'Class'}
      backTo={`/app/teacher/classes/${classId}`}
      title="Solution lab"
    >
      <div className="teacher-stack teacher-page-stack solution-lab">
        <div>
          <div className="teacher-eyebrow">Internal</div>
          <h1>Solution lab</h1>
          <p className="teacher-muted">
            Generate a worked solution and concept tags for a bank question, then ask about one concept.
            Student work is not included.
          </p>
        </div>

        <div className="solution-lab__grid">
          {classRoom.data ? (
            <SolutionLabBrowse
              classId={classId}
              classLevel={classLevel}
              onToggle={toggleQuestion}
              pickedByType={pickedByType}
              selectedIds={selectedIds}
              subject={subject}
            />
          ) : (
            <section className="teacher-panel">Loading class…</section>
          )}

          <div className="teacher-stack solution-lab__studio">
            <section className="teacher-panel teacher-stack">
              <div>
                <div className="teacher-eyebrow">Chosen questions</div>
                <h2>Active question</h2>
              </div>
              {basket.length ? (
                <div className="solution-lab__basket">
                  {basket.map((question, index) => (
                    <button
                      className={`solution-lab__basket-item${question.id === activeId ? ' is-active' : ''}`}
                      key={question.id}
                      onClick={() => {
                        if (question.id !== activeId) showQuestion(question);
                      }}
                      type="button"
                    >
                      Question {index + 1}
                      <span>{question.questionType.replaceAll('_', ' ')}</span>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="teacher-muted">Select a question from the bank.</p>
              )}
              {active ? (
                <CustomSelectQuestionCard onToggle={() => undefined} question={active} readOnly selected={false} />
              ) : null}
            </section>

            <section className="teacher-panel teacher-stack">
              <div>
                <div className="teacher-eyebrow">Prompt</div>
                <h2>How the solution is written</h2>
              </div>
              {presetsQuery.isError ? (
                <div className="teacher-stack">
                  <div className="topics-empty">{requestErrorMessage(presetsQuery.error, 'Could not load prompt presets.')}</div>
                  <button className="teacher-button secondary" onClick={() => void presetsQuery.refetch()} type="button">
                    Retry presets
                  </button>
                </div>
              ) : (
                <>
                  <div className="solution-lab__presets" role="radiogroup" aria-label="Prompt preset">
                    {presets.map((preset) => (
                      <button
                        aria-checked={preset.id === presetId}
                        className={`solution-lab__preset${preset.id === presetId ? ' is-active' : ''}`}
                        key={preset.id}
                        onClick={() => choosePreset(preset.id)}
                        role="radio"
                        type="button"
                      >
                        <strong>{preset.label}</strong>
                        <span>{preset.description}</span>
                      </button>
                    ))}
                  </div>
                  <label className="solution-lab__field">
                    <span>{selectedPreset?.instructionsKind === 'concepts' ? 'Concept-tagging instructions' : 'Solver instructions'}</span>
                    <textarea
                      onChange={(event) => {
                        setInstructionsDirty(true);
                        setInstructions(event.target.value);
                      }}
                      rows={12}
                      value={instructions}
                    />
                  </label>
                  <label className="solution-lab__marks">
                    <span>Marks</span>
                    <input
                      max={20}
                      min={0.5}
                      onChange={(event) => setMaxMarks(Number(event.target.value))}
                      step={0.5}
                      type="number"
                      value={maxMarks}
                    />
                  </label>
                  <button
                    className="teacher-button"
                    disabled={!active || instructions.trim().length < 20 || solve.isPending}
                    onClick={() => solve.mutate()}
                    type="button"
                  >
                    {solve.isPending ? 'Generating…' : 'Generate'}
                  </button>
                  {solve.isError ? (
                    <div className="topics-empty">{requestErrorMessage(solve.error, 'Could not generate a solution.')}</div>
                  ) : null}
                </>
              )}
            </section>

            {currentRun ? (
              <section className="teacher-panel teacher-stack">
                <div className="solution-lab__result-head">
                  <div>
                    <div className="teacher-eyebrow">Result</div>
                    <h2>Solution and concepts</h2>
                  </div>
                  <span className="teacher-muted">{currentRun.elapsedMs} ms</span>
                </div>
                {history.length > 1 ? (
                  <div className="solution-lab__history">
                    {history.map((run, index) => (
                      <button
                        className={run.id === currentRun.id ? 'is-active' : ''}
                        key={run.id}
                        onClick={() => {
                          setCurrentRunId(run.id);
                          setMessages([]);
                          setDraft('');
                        }}
                        type="button"
                      >
                        Run {index + 1}
                      </button>
                    ))}
                  </div>
                ) : null}
                <div className="solution-lab__prose">
                  <CorrectorMathText mode="block" text={currentRun.solution} />
                </div>
                {currentRun.finalAnswer ? (
                  <p>
                    <strong>Final answer: </strong>
                    <CorrectorMathText mode="inline" text={currentRun.finalAnswer} />
                  </p>
                ) : null}
                {currentRun.bankAnswer ? (
                  <p>
                    <strong>Bank answer: </strong>
                    <CorrectorMathText mode="inline" text={currentRun.bankAnswer} />
                  </p>
                ) : (
                  <p className="teacher-muted">No bank answer is stored for this question.</p>
                )}
                {currentRun.keyIdea ? (
                  <p>
                    <strong>Key idea: </strong>
                    <CorrectorMathText mode="inline" text={currentRun.keyIdea} />
                  </p>
                ) : null}
                <div className="solution-lab__concepts">
                  {currentRun.concepts.length ? (
                    currentRun.concepts.map((concept) => (
                      <button
                        className="solution-lab__concept"
                        key={concept.name}
                        onClick={() => sendMessage(openerFor(opener, concept.name, classAudience), concept.name)}
                        type="button"
                      >
                        <strong>{concept.name}</strong>
                        {concept.whyUsed ? <span>{concept.whyUsed}</span> : null}
                      </button>
                    ))
                  ) : (
                    <p className="teacher-muted">No concept tags came back.</p>
                  )}
                </div>
                <button className="teacher-button secondary" onClick={() => setShowJson((open) => !open)} type="button">
                  {showJson ? 'Hide JSON' : 'Raw JSON'}
                </button>
                {showJson ? <pre className="solution-lab__json">{JSON.stringify(currentRun, null, 2)}</pre> : null}
              </section>
            ) : null}

            <section className="teacher-panel teacher-stack">
              <div>
                <div className="teacher-eyebrow">Discussion</div>
                <h2>Ask about a concept</h2>
                <p className="teacher-muted">A concept chip sends the opener. There is no student attempt in this chat.</p>
              </div>
              <label className="solution-lab__field">
                <span>Opener</span>
                <textarea onChange={(event) => setOpener(event.target.value)} rows={4} value={opener} />
              </label>
              <div className="solution-lab__thread" role="log">
                {messages.length ? (
                  messages.map((message, index) => (
                    <div className={`solution-lab__turn solution-lab__turn--${message.role}`} key={`${message.role}-${index}`}>
                      <span className="solution-lab__speaker">{message.role === 'user' ? 'You' : 'Tutor'}</span>
                      <CorrectorMathText mode="block" text={message.text} />
                    </div>
                  ))
                ) : (
                  <p className="teacher-muted">Generate a solution, then tap a concept.</p>
                )}
                {chat.isPending ? <p className="teacher-muted">Replying…</p> : null}
              </div>
              {chat.isError ? (
                <div className="topics-empty">{requestErrorMessage(chat.error, 'Could not get a reply.')}</div>
              ) : null}
              <form
                className="solution-lab__composer"
                onSubmit={(event) => {
                  event.preventDefault();
                  sendMessage(draft);
                }}
              >
                <textarea
                  onChange={(event) => setDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && !event.shiftKey) {
                      event.preventDefault();
                      sendMessage(draft);
                    }
                  }}
                  placeholder="Ask a follow-up"
                  rows={3}
                  value={draft}
                />
                <button className="teacher-button" disabled={!currentRun || !draft.trim() || chat.isPending} type="submit">
                  Send
                </button>
              </form>
            </section>
          </div>
        </div>
      </div>
    </TeacherShell>
  );
}
