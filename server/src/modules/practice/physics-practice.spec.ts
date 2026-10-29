import { BadRequestException } from '@nestjs/common';
import { buildPyqGradingSetup } from '../pyq/pyq-grading-setup';
import { PhysicsPracticeRepository } from './physics-practice.repository';
import {
  chapterNumberFromCode,
  emptyPracticeCounts,
  mathPracticeQuestionFilter,
  parsePracticeCounts,
  physicsPracticeQuestionFilter,
  practiceQuestionForStudent,
  practiceSubjectFromCode,
  PracticeCountError,
  samplePracticeQuestions,
  worksheetRowToPracticeQuestion,
  type WorksheetPracticeRow,
} from './physics-practice';

const MOTION = '11111111-1111-4111-8111-111111111111';
const FORCES = '22222222-2222-4222-8222-222222222222';

function row(partial: Partial<WorksheetPracticeRow> & Pick<WorksheetPracticeRow, 'id'>): WorksheetPracticeRow {
  return {
    question_number: 'C09',
    question_type: 'mcq',
    body: 'Which statement is correct?',
    latex_body: null,
    options: [
      { key: 'A', text: 'Speed is a vector' },
      { key: 'B', text: 'Speed is a scalar' },
    ],
    correct_option: 'B',
    marks: null,
    case_passage: null,
    sub_questions: null,
    answer: 'The correct option is B: Speed is a scalar.',
    solution_steps: ['Speed has magnitude only.', 'Velocity has direction.'],
    image_url: null,
    image_required: false,
    diagram_description: null,
    diagrams: null,
    chapter_name: 'Describing Motion Around Us',
    chapter_number: 4,
    chapter_code: 'P9-CH04-MOTION',
    ...partial,
  };
}

describe('Class 9 physics practice selection', () => {
  it('reads the chapter index from the ontology code', () => {
    expect(chapterNumberFromCode('P9-CH04-MOTION')).toBe(4);
    expect(chapterNumberFromCode('P9-CH10-SOUND')).toBe(10);
    expect(chapterNumberFromCode('P9-CH1-MOTION')).toBe(1);
    expect(chapterNumberFromCode('C9-CH02-LINEAR-POLYNOMIALS')).toBe(2);
    expect(chapterNumberFromCode('class_09')).toBeNull();
    expect(practiceSubjectFromCode('P9-CH04-MOTION')).toBe('physics');
    expect(practiceSubjectFromCode('C9-CH08-SEQUENCES')).toBe('math');
    expect(practiceSubjectFromCode('class_09')).toBeNull();
  });

  it('keeps verified worksheet rows and requires an answer key', () => {
    const filter = physicsPracticeQuestionFilter('q');
    expect(filter).toContain("q.subject = 'physics'");
    expect(filter).toContain("q.class_level = 'class_09'");
    expect(filter).toContain("q.status = 'verified'");
    expect(filter).toContain('q.parent_question_id IS NULL');
    expect(filter).toContain("'worksheet_simple'");
    expect(filter).toContain("'worksheet_simple_web'");
    expect(filter).toContain('q.correct_option');
    expect(filter).toContain('q.solution_steps');
  });

  it('keeps Ganita Manjari rows, including CBQ stored as class 9', () => {
    const filter = mathPracticeQuestionFilter('q');
    expect(filter).toContain("'mathematics'");
    expect(filter).toContain("'class_09'");
    expect(filter).toContain("'9'");
    expect(filter).toContain("'gpt4o_vision'");
    expect(filter).toContain("'cbq_pipeline'");
    expect(filter).toContain("'case_based'");
    expect(filter).not.toContain('chapter_number');
  });

  it('rejects counts that are not whole numbers', () => {
    expect(parsePracticeCounts({ mcq: 2, short_answer: 0 })).toEqual({
      ...emptyPracticeCounts(),
      mcq: 2,
    });
    expect(parsePracticeCounts({ mcq: 1.5 })).toBeNull();
    expect(parsePracticeCounts({ long_answer: -1 })).toBeNull();
    expect(parsePracticeCounts(null)).toBeNull();
  });

  it('caps each question type and keeps the paper in type order', () => {
    const rows = [
      { id: 's1', questionType: 'short_answer' },
      { id: 'm1', questionType: 'mcq' },
      { id: 'c1', questionType: 'case_study' },
      { id: 'm2', questionType: 'mcq' },
    ];
    const picked = samplePracticeQuestions(rows, {
      ...emptyPracticeCounts(),
      mcq: 2,
      short_answer: 1,
      case_study: 1,
    }, () => 0);
    expect(picked.map((item) => item.questionType)).toEqual(['mcq', 'mcq', 'short_answer', 'case_study']);
    expect(() => samplePracticeQuestions(rows, { ...emptyPracticeCounts(), mcq: 3 }, () => 0))
      .toThrow(PracticeCountError);
    expect(() => samplePracticeQuestions(rows, emptyPracticeCounts(), () => 0)).toThrow(/at least one/);
  });
});

describe('worksheet questions as a practice paper', () => {
  it('maps flat columns into a one-mark corrector item and hides the key from the student', () => {
    const question = worksheetRowToPracticeQuestion(row({
      id: MOTION,
      image_required: true,
      diagram_description: 'A car on a straight road.',
      image_url: 'https://cdn.example/motion.png',
      diagrams: [{ storage_uri: 'https://cdn.example/motion-2.png', description: 'Second view' }],
    }));
    expect(question).not.toBeNull();
    if (!question) return;
    expect(question.maxMarks).toBe(1);
    expect(question.options.map((option) => option.label)).toEqual(['A', 'B']);
    expect(question.assets.map((asset) => asset.url)).toEqual([
      'https://cdn.example/motion.png',
      'https://cdn.example/motion-2.png',
    ]);
    expect(question.contentMd).not.toContain('Figure:');
    expect(practiceQuestionForStudent(question).solution).toBeNull();

    const missingFigure = worksheetRowToPracticeQuestion(row({
      id: MOTION,
      image_required: true,
      diagram_description: 'A car on a straight road.',
    }));
    expect(missingFigure?.contentMd).toContain('Figure: A car on a straight road.');

    const setup = buildPyqGradingSetup([question], {
      classLevel: 9,
      renumber: true,
      subject: 'physics',
    });
    expect(setup.classLevel).toBe(9);
    expect(setup.subject).toBe('physics');
    expect(setup.marks).toEqual([{ questionNumber: '1', maxMarks: 1 }]);
    expect(setup.questions[0]?.solution?.finalAnswer).toContain('Speed is a scalar');
    expect(setup.questions[0]?.solution?.solution).toContain('Speed has magnitude only.');
    expect(setup.questions[0]?.referenceImageUrls).toEqual([
      'https://cdn.example/motion.png',
      'https://cdn.example/motion-2.png',
    ]);
  });

  it('keeps a case study as one item with its parts', () => {
    const question = worksheetRowToPracticeQuestion(row({
      id: FORCES,
      question_type: 'case_study',
      question_number: 'D03',
      case_passage: 'A trolley rolls down a ramp.',
      body: 'Answer the parts below.',
      options: null,
      correct_option: null,
      sub_questions: [
        { question_number: 'i', body: 'Name the force.', question_type: 'short_answer', options: [] },
      ],
    }));
    const setup = buildPyqGradingSetup(question ? [question] : [], {
      classLevel: 9,
      renumber: true,
      subject: 'physics',
    });
    expect(setup.questions[0]?.question).toContain('A trolley rolls down a ramp.');
    expect(setup.questions[0]?.question).toContain('Name the force.');
  });

  it('uses child rows as parts and counts a CBQ as a maths case study', () => {
    const question = worksheetRowToPracticeQuestion(row({
      id: FORCES,
      question_type: 'case_based',
      sub_questions: [
        { question_number: 'i', body: 'From the JSON.', question_type: 'short_answer', options: [] },
      ],
    }), 0, [
      row({
        id: '33333333-3333-4333-8333-333333333333',
        question_number: 'a',
        question_type: 'short_answer',
        body: 'From the child row.',
        options: null,
        correct_option: null,
        answer: null,
        solution_steps: null,
      }),
    ]);
    expect(question?.questionType).toBe('case_study');
    expect(question?.children.map((child) => child.contentMd)).toEqual(['From the child row.']);
    const setup = buildPyqGradingSetup(question ? [question] : [], {
      classLevel: 9,
      renumber: true,
      subject: 'math',
    });
    expect(setup.subject).toBe('math');
    expect(setup.questions[0]?.question).toContain('From the child row.');
    expect(setup.questions[0]?.question).not.toContain('From the JSON.');
  });

  it('reads a CBQ part from its text field and keeps the part solution off the paper', () => {
    const question = worksheetRowToPracticeQuestion(row({
      id: FORCES,
      question_type: 'case_based',
      sub_questions: [
        {
          text: '(a) Decide whether the heights form an AP.',
          marks: 1,
          solution: 'SECRET WORKING',
          final_answer: 'GP',
        },
      ],
    }), 0);
    expect(question?.children[0]?.questionKey).toBe('a');
    expect(question?.children[0]?.contentMd).toContain('Decide whether the heights form an AP.');
    expect(JSON.stringify(question ? practiceQuestionForStudent(question) : null)).not.toContain('SECRET WORKING');
  });

  it('drops a row that has no answer key', () => {
    expect(worksheetRowToPracticeQuestion(row({
      id: MOTION,
      answer: null,
      correct_option: null,
      solution_steps: [],
    }))).toBeNull();
  });
});

describe('PhysicsPracticeRepository', () => {
  it('lists chapters from ontology titles that have eligible questions', async () => {
    const query = jest.fn().mockResolvedValue([
      {
        chapter_code: 'P9-CH07-WORK',
        title_en: 'Work, Energy, and Simple Machines',
        chapter_number: 7,
        sort_order: 7,
        question_type: 'mcq',
        n: 47,
      },
      {
        chapter_code: 'P9-CH07-WORK',
        title_en: 'Work, Energy, and Simple Machines',
        chapter_number: 7,
        sort_order: 7,
        question_type: 'long_answer',
        n: 50,
      },
    ]);
    const repo = new PhysicsPracticeRepository({ isEnabled: () => true, query } as never);
    await expect(repo.listChapters()).resolves.toEqual([
      {
        chapterCode: 'P9-CH07-WORK',
        chapterNumber: 7,
        title: 'Work, Energy, and Simple Machines',
        questionCount: 97,
        counts: { ...emptyPracticeCounts(), mcq: 47, long_answer: 50 },
      },
    ]);
    const sql = String(query.mock.calls[0][0]);
    expect(sql).toContain("status = 'verified'");
    expect(sql).toContain('parent_question_id IS NULL');
    expect(sql).toContain("class_level = 'class_09'");
    expect(sql).toContain('grade = 9');
    expect(sql).toContain('q.chapter_name = c.title_en');
    expect(sql).toContain('q.chapter_number = c.chapter_number');
  });

  it('refuses an id that is outside the published chapter filter', async () => {
    const query = jest.fn().mockResolvedValue([]);
    const repo = new PhysicsPracticeRepository({ isEnabled: () => true, query } as never);
    await expect(repo.questionsByIds([MOTION])).rejects.toBeInstanceOf(BadRequestException);
    const sql = String(query.mock.calls[0][0]);
    expect(sql).toContain('ontology_chapters');
    expect(sql).not.toContain(MOTION);
    expect(query.mock.calls[0][1]).toEqual([[MOTION]]);
  });

  it('lists maths chapters by title, without the physics chapter index', async () => {
    const query = jest.fn().mockResolvedValue([]);
    const repo = new PhysicsPracticeRepository({ isEnabled: () => true, query } as never);
    await expect(repo.listChapters('math')).resolves.toEqual([]);
    const sql = String(query.mock.calls[0][0]);
    expect(sql).toContain("subject = 'math'");
    expect(sql).toContain("'cbq_pipeline'");
    expect(sql).toContain("WHEN q.question_type = 'case_based' THEN 'case_study'");
    expect(sql).not.toContain('q.chapter_number = c.chapter_number');
  });
});
