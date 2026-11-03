import {
  assertSubjectForGrade,
  canonicalSubject,
  correctorSubject,
  correctorSubjectForScienceStream,
  correctorSubjectFromPaper,
  kbSubject,
  normalizeSubject,
  subjectLabel,
  studentSubjects,
  subjectsForGrade,
  teacherSubjects,
} from './subject';

describe('subject helpers', () => {
  it('normalizes maths aliases and known subjects', () => {
    expect(normalizeSubject('Maths')).toBe('math');
    expect(normalizeSubject('Mathematics')).toBe('math');
    expect(normalizeSubject('SCIENCE')).toBe('science');
    expect(normalizeSubject('physics')).toBe('physics');
    expect(normalizeSubject('Chemistry')).toBe('chemistry');
    expect(normalizeSubject('Biology')).toBe('biology');
    expect(normalizeSubject('')).toBeNull();
    expect(normalizeSubject('history')).toBeNull();
  });

  it('labels and KB names follow the stored code', () => {
    expect(subjectLabel('math')).toBe('Mathematics');
    expect(subjectLabel('science')).toBe('Science');
    expect(subjectLabel('physics')).toBe('Physics');
    expect(subjectLabel('chemistry')).toBe('Chemistry');
    expect(subjectLabel('biology')).toBe('Biology');
    expect(subjectLabel(null)).toBe('Mathematics');
    expect(kbSubject('maths')).toBe('Mathematics');
    expect(kbSubject('science')).toBe('Science');
    expect(kbSubject('physics')).toBe('Physics');
    expect(canonicalSubject(undefined)).toBe('math');
  });

  it('offers Science through CBSE class 10 and separate sciences from class 11', () => {
    expect(subjectsForGrade('CLASS_10')).toEqual(['math', 'science']);
    expect(subjectsForGrade('CLASS_6')).toEqual(['math', 'science']);
    expect(subjectsForGrade('CLASS_11')).toEqual(['math', 'physics', 'chemistry', 'biology']);
    expect(subjectsForGrade('CLASS_12')).toEqual(['math', 'physics', 'chemistry', 'biology']);
    expect(subjectsForGrade(null)).toEqual(['math']);
    expect(teacherSubjects('ICSE', 'CLASS_9')).toEqual(['math', 'physics', 'chemistry', 'biology']);
    expect(teacherSubjects('ICSE', 'CLASS_6')).toEqual(['math', 'physics', 'chemistry', 'biology']);
  });

  it('scopes the student classroom by board, class, and stream', () => {
    expect(studentSubjects('CBSE', 'CLASS_10', null)).toEqual(['math', 'science']);
    expect(studentSubjects('ICSE', 'CLASS_9', null)).toEqual(['math', 'physics', 'chemistry', 'biology']);
    expect(studentSubjects('CBSE', 'CLASS_12', 'PCM')).toEqual(['math', 'physics', 'chemistry']);
    expect(studentSubjects('ICSE', 'CLASS_12', 'PCB')).toEqual(['physics', 'chemistry', 'biology']);
    expect(studentSubjects('CBSE', 'CLASS_11', 'COMMERCE')).toEqual([]);
    expect(studentSubjects(null, 'CLASS_10', null)).toEqual([]);
  });

  it('maps Science and Physics classes to the Physics corrector pack', () => {
    expect(correctorSubject('physics')).toBe('physics');
    expect(correctorSubject('science')).toBe('physics');
    expect(correctorSubject('SCIENCE')).toBe('physics');
    expect(correctorSubject('math')).toBe('math');
    expect(correctorSubject('Mathematics')).toBe('math');
    expect(correctorSubject(undefined)).toBe('math');
    expect(correctorSubject('history')).toBe('math');
    expect(correctorSubject('chemistry')).toBe('chemistry');
    expect(correctorSubject('chem')).toBe('chemistry');
    expect(correctorSubject('biology')).toBe('chemistry');
    expect(correctorSubject('bio')).toBe('chemistry');
  });

  it('marks a Science stream with the matching corrector, and biology with chemistry', () => {
    expect(correctorSubjectForScienceStream('physics')).toBe('physics');
    expect(correctorSubjectForScienceStream('chemistry')).toBe('chemistry');
    expect(correctorSubjectForScienceStream('biology')).toBe('chemistry');
  });

  it('reads a published paper code into the matching pack', () => {
    expect(correctorSubjectFromPaper('Physics', '042')).toBe('physics');
    expect(correctorSubjectFromPaper('Mathematics', '041')).toBe('math');
    expect(correctorSubjectFromPaper('Chemistry', '043')).toBe('chemistry');
    expect(correctorSubjectFromPaper('Biology', '044')).toBe('chemistry');
    expect(correctorSubjectFromPaper('Physics', null)).toBe('physics');
  });

  it('rejects a subject the board and class do not offer', () => {
    expect(assertSubjectForGrade('math', 'CLASS_10')).toBe('math');
    expect(assertSubjectForGrade('science', 'CLASS_10')).toBe('science');
    expect(assertSubjectForGrade('physics', 'CLASS_11')).toBe('physics');
    expect(assertSubjectForGrade('biology', 'CLASS_12')).toBe('biology');
    expect(assertSubjectForGrade('physics', 'CLASS_9', 'ICSE')).toBe('physics');
    expect(assertSubjectForGrade(undefined, 'CLASS_10')).toBe('math');
    expect(() => assertSubjectForGrade('physics', 'CLASS_10')).toThrow(/not available for the selected board and class/);
    expect(() => assertSubjectForGrade('science', 'CLASS_11')).toThrow(/not available for the selected board and class/);
    expect(() => assertSubjectForGrade('science', 'CLASS_9', 'ICSE')).toThrow(/not available for the selected board and class/);
    expect(() => assertSubjectForGrade('chemistry', 'CLASS_10')).toThrow(/not available for the selected board and class/);
    expect(assertSubjectForGrade('chemistry', 'CLASS_12')).toBe('chemistry');
    expect(() => assertSubjectForGrade('history', 'CLASS_10')).toThrow(/Maths, Science, Physics, Chemistry, or Biology/);
  });
});
