import { ChevronDown } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import {
  fetchKbChapters,
  fetchKbConcepts,
  fetchKbQuestions,
  type CustomSelectQuestionType,
  type KbBrowseQuestion,
} from '../../../lib/queries';
import { SECTION_TYPE_OPTIONS, type QuickSectionQuestionType } from '../../../lib/worksheet/section-presets';
import type { QuickChapterSelection } from '../worksheet/TopicsStep';
import CustomSelectQuestionCard from '../worksheet/CustomSelectQuestionCard';
import {
  ALL_CONCEPTS_VALUE,
  CUSTOM_SELECT_CONCEPT_FILTER_ENABLED,
  chapterSelectLabel,
  customSelectConceptDisabled,
  customSelectTypeTabsEnabled,
  nextCustomSelectOnChapterChange,
  nextStoredConceptCode,
} from '../worksheet/custom-select-filters';

const PAGE_SIZE = 20;
const SECTION_ORDER: QuickSectionQuestionType[] = ['mcq', 'very_short', 'short', 'long', 'case_study'];
const CATALOG_SECTION_LABELS: Record<QuickSectionQuestionType, string> = {
  mcq: 'MCQ',
  very_short: 'Very Short',
  short: 'Short',
  long: 'Long',
  case_study: 'Case Study',
};

function queryErrorMessage(error: unknown, fallback: string) {
  const response = (error as { response?: { data?: { error?: { message?: unknown }; message?: unknown } } })?.response?.data;
  const message = response?.error?.message ?? response?.message ?? (error as Error)?.message;
  return typeof message === 'string' && message.trim() ? message.trim() : fallback;
}

function firstSectionWithQuestions(
  counts?: Partial<Record<QuickSectionQuestionType, number>> | null,
): QuickSectionQuestionType | null {
  return SECTION_ORDER.find((type) => (counts?.[type] ?? 0) > 0) ?? null;
}

function FilterSelect({
  children,
  disabled,
  label,
  onChange,
  value,
}: {
  children: ReactNode;
  disabled?: boolean;
  label: string;
  onChange: (value: string) => void;
  value: string;
}) {
  return (
    <label className="stitch-test-config-card__field custom-select-filter">
      <span>{label}</span>
      <div className="stitch-select-wrap">
        <select
          className="stitch-select"
          disabled={disabled}
          onChange={(event) => onChange(event.target.value)}
          value={value}
        >
          {children}
        </select>
        <ChevronDown className="stitch-select__icon" size={16} />
      </div>
    </label>
  );
}

export default function SolutionLabBrowse({
  classId,
  classLevel,
  subject,
  selectedIds,
  pickedByType,
  onToggle,
}: {
  classId: string;
  classLevel: string;
  subject: string;
  selectedIds: Set<string>;
  pickedByType: Partial<Record<QuickSectionQuestionType, number>>;
  onToggle: (question: KbBrowseQuestion) => void;
}) {
  const [chapter, setChapter] = useState<QuickChapterSelection | null>(null);
  const [conceptCode, setConceptCode] = useState(ALL_CONCEPTS_VALUE);
  const [sectionType, setSectionType] = useState<QuickSectionQuestionType>('mcq');
  const listRef = useRef<HTMLDivElement>(null);
  const [browseKey, setBrowseKey] = useState<string | undefined>(undefined);

  const kbChapters = useQuery({
    queryKey: ['kb-chapters', classId, classLevel, subject],
    queryFn: () => fetchKbChapters(classId, { classLevel, subject }),
    retry: false,
  });

  const chapterOptions = useMemo(
    () =>
      (kbChapters.data ?? []).map((item) => ({
        id: item.id,
        canonicalChapterId: item.canonicalChapterId,
        documentId: item.documentId,
        chapterNumber: item.chapterNumber,
        title: item.title,
        partLabel: item.partLabel,
        bookLabel: item.bookLabel,
      })),
    [kbChapters.data],
  );

  if (
    kbChapters.isSuccess
    && chapter
    && !chapterOptions.some((option) => option.id === chapter.id)
  ) {
    const next = nextCustomSelectOnChapterChange(null);
    setChapter(next.chapter);
    setConceptCode(next.conceptCode);
  }

  const chapterQuery = chapter
    ? chapter.canonicalChapterId
      ? { canonicalChapterId: chapter.canonicalChapterId, chapterNumber: chapter.chapterNumber }
      : { documentId: chapter.documentId, chapterNumber: chapter.chapterNumber }
    : null;

  const kbConcepts = useQuery({
    queryKey: ['kb-concepts', classId, classLevel, subject, chapter?.canonicalChapterId ?? chapter?.id],
    queryFn: () =>
      fetchKbConcepts(classId, {
        classLevel,
        subject,
        ...chapterQuery!,
      }),
    enabled: CUSTOM_SELECT_CONCEPT_FILTER_ENABLED && Boolean(chapter && chapterQuery),
    retry: false,
  });

  if (CUSTOM_SELECT_CONCEPT_FILTER_ENABLED && kbConcepts.isSuccess) {
    const nextConcept = nextStoredConceptCode(conceptCode, kbConcepts.data?.items ?? []);
    if (nextConcept !== conceptCode) setConceptCode(nextConcept);
  }

  const questionsQuery = useInfiniteQuery({
    queryKey: [
      'kb-browse-questions',
      classId,
      classLevel,
      subject,
      chapter?.canonicalChapterId ?? chapter?.id,
      CUSTOM_SELECT_CONCEPT_FILTER_ENABLED ? conceptCode : ALL_CONCEPTS_VALUE,
      sectionType,
    ],
    queryFn: ({ pageParam }) =>
      fetchKbQuestions(classId, {
        classLevel,
        subject,
        questionType: sectionType as CustomSelectQuestionType,
        offset: pageParam,
        limit: PAGE_SIZE,
        ...(CUSTOM_SELECT_CONCEPT_FILTER_ENABLED && conceptCode ? { concept: conceptCode } : {}),
        ...chapterQuery!,
      }),
    initialPageParam: 0,
    getNextPageParam: (lastPage, pages) => {
      const loaded = pages.reduce((sum, page) => sum + page.items.length, 0);
      return loaded < lastPage.total ? loaded : undefined;
    },
    enabled: Boolean(chapter && chapterQuery),
    retry: false,
  });

  const sectionCounts = questionsQuery.data?.pages[0]?.sectionCounts;
  const questions = useMemo(
    () => questionsQuery.data?.pages.flatMap((page) => page.items) ?? [],
    [questionsQuery.data],
  );
  const total = questionsQuery.data?.pages[0]?.total ?? 0;
  const conceptItems = kbConcepts.data?.items ?? [];
  const typeTabsEnabled = customSelectTypeTabsEnabled(chapter);
  const conceptDisabled = customSelectConceptDisabled(chapter);

  useEffect(() => {
    listRef.current?.scrollTo({ top: 0 });
  }, [chapter?.id, conceptCode, sectionType]);

  const nextBrowseKey = chapter ? `${chapter.id}:${conceptCode}` : undefined;
  if (sectionCounts && nextBrowseKey && browseKey !== nextBrowseKey) {
    setBrowseKey(nextBrowseKey);
    if ((sectionCounts[sectionType] ?? 0) === 0) {
      const nextSection = firstSectionWithQuestions(sectionCounts);
      if (nextSection) setSectionType(nextSection);
    }
  }

  const changeChapter = (chapterId: string) => {
    const nextChapter = chapterOptions.find((option) => option.id === chapterId) ?? null;
    const next = nextCustomSelectOnChapterChange(nextChapter);
    setChapter(next.chapter);
    setConceptCode(next.conceptCode);
  };

  return (
    <section className="teacher-panel teacher-stack custom-select-flow solution-lab-browse">
      <div>
        <div className="teacher-eyebrow">Question bank</div>
        <h2>Pick a question</h2>
        <p className="teacher-muted">Same chapter and section browser as custom selection. Nothing here is saved as a worksheet.</p>
      </div>

      <div className="custom-select-filters">
        <FilterSelect
          disabled={kbChapters.isLoading}
          label="Chapter"
          onChange={changeChapter}
          value={chapter?.id ?? ''}
        >
          <option value="">
            {kbChapters.isLoading ? 'Loading chapters…' : chapterOptions.length ? 'Select a chapter' : 'No chapters found'}
          </option>
          {chapter && !chapterOptions.some((option) => option.id === chapter.id) ? (
            <option value={chapter.id}>{chapterSelectLabel(chapter)}</option>
          ) : null}
          {chapterOptions.map((option) => (
            <option key={option.id} value={option.id}>
              {chapterSelectLabel(option)}
            </option>
          ))}
        </FilterSelect>

        {CUSTOM_SELECT_CONCEPT_FILTER_ENABLED ? (
          <FilterSelect
            disabled={conceptDisabled}
            label="Concept"
            onChange={setConceptCode}
            value={conceptCode}
          >
            <option value={ALL_CONCEPTS_VALUE}>All concepts</option>
            {conceptItems.map((item) => (
              <option key={item.code} value={item.code}>
                {item.name}
              </option>
            ))}
          </FilterSelect>
        ) : null}
      </div>

      {kbChapters.isError ? (
        <div className="teacher-stack">
          <div className="topics-empty">{queryErrorMessage(kbChapters.error, 'Could not load chapters.')}</div>
          <button className="teacher-button secondary" onClick={() => void kbChapters.refetch()} type="button">
            Retry chapters
          </button>
        </div>
      ) : null}

      <div className="custom-select-sections" role="tablist" aria-label="Question sections">
        {SECTION_TYPE_OPTIONS.map((option) => {
          const bankCount = sectionCounts?.[option.value] ?? 0;
          const picked = pickedByType[option.value] ?? 0;
          return (
            <button
              aria-selected={sectionType === option.value}
              className={`custom-select-section${sectionType === option.value ? ' is-active' : ''}`}
              disabled={!typeTabsEnabled}
              key={option.value}
              onClick={() => setSectionType(option.value)}
              role="tab"
              type="button"
            >
              <strong>{CATALOG_SECTION_LABELS[option.value]}</strong>
              <span className="custom-select-section__meta">
                <span className="custom-select-section__count">{bankCount}</span>
                {picked ? <span className="custom-select-section__picked">{picked}</span> : null}
              </span>
            </button>
          );
        })}
      </div>

      <div className="custom-select-list solution-lab-browse__list" ref={listRef}>
        {!chapter ? (
          <div className="topics-empty">Pick a chapter to see questions.</div>
        ) : questionsQuery.isLoading ? (
          <div className="topics-empty">Loading questions…</div>
        ) : questionsQuery.isError ? (
          <div className="teacher-stack">
            <div className="topics-empty">{queryErrorMessage(questionsQuery.error, 'Could not load questions.')}</div>
            <button className="teacher-button secondary" onClick={() => void questionsQuery.refetch()} type="button">
              Retry
            </button>
          </div>
        ) : !questions.length ? (
          <div className="topics-empty">No questions in this section for the selected chapter.</div>
        ) : (
          questions.map((question) => (
            <CustomSelectQuestionCard
              key={question.id}
              onToggle={() => onToggle(question)}
              question={question}
              selected={selectedIds.has(question.id)}
            />
          ))
        )}
        {chapter && questions.length < total ? (
          <button
            className="teacher-button secondary"
            disabled={questionsQuery.isFetchingNextPage}
            onClick={() => void questionsQuery.fetchNextPage()}
            type="button"
          >
            {questionsQuery.isFetchingNextPage ? 'Loading more…' : `Load more (${questions.length} of ${total})`}
          </button>
        ) : null}
      </div>
    </section>
  );
}
