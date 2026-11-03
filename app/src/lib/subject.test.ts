import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  assertSubjectForGrade,
  canonicalSubject,
  kbSubject,
  normalizeSubject,
  subjectLabel,
  studentSubjects,
  subjectsForGrade,
} from './subject.ts';

describe('subject helpers', () => {
  it('normalizes maths aliases and known subjects', () => {
    assert.equal(normalizeSubject('Maths'), 'math');
    assert.equal(normalizeSubject('Mathematics'), 'math');
    assert.equal(normalizeSubject('SCIENCE'), 'science');
    assert.equal(normalizeSubject('physics'), 'physics');
    assert.equal(normalizeSubject('Chemistry'), 'chemistry');
    assert.equal(normalizeSubject('Biology'), 'biology');
    assert.equal(normalizeSubject(''), null);
    assert.equal(normalizeSubject('history'), null);
  });

  it('labels and KB names follow the stored code', () => {
    assert.equal(subjectLabel('math'), 'Mathematics');
    assert.equal(subjectLabel('science'), 'Science');
    assert.equal(subjectLabel('physics'), 'Physics');
    assert.equal(subjectLabel('chemistry'), 'Chemistry');
    assert.equal(subjectLabel(null), 'Mathematics');
    assert.equal(kbSubject('maths'), 'Mathematics');
    assert.equal(kbSubject('science'), 'Science');
    assert.equal(kbSubject('physics'), 'Physics');
    assert.equal(canonicalSubject(undefined), 'math');
  });

  it('offers Science through CBSE class 10 and separate sciences from class 11', () => {
    assert.deepEqual(subjectsForGrade('CLASS_10'), ['math', 'science']);
    assert.deepEqual(subjectsForGrade('CLASS_6'), ['math', 'science']);
    assert.deepEqual(subjectsForGrade('CLASS_11'), ['math', 'physics', 'chemistry', 'biology']);
    assert.deepEqual(subjectsForGrade('CLASS_12'), ['math', 'physics', 'chemistry', 'biology']);
    assert.deepEqual(subjectsForGrade(null), ['math']);
    assert.deepEqual(studentSubjects('CBSE', 'CLASS_10', null), ['math', 'science']);
    assert.deepEqual(studentSubjects('ICSE', 'CLASS_9', null), ['math', 'physics', 'chemistry', 'biology']);
    assert.deepEqual(studentSubjects('CBSE', 'CLASS_12', 'PCB'), ['physics', 'chemistry', 'biology']);
    assert.deepEqual(studentSubjects('ICSE', 'CLASS_11', 'COMMERCE'), []);
  });

  it('rejects a subject the board and class do not offer', () => {
    assert.equal(assertSubjectForGrade('math', 'CLASS_10'), 'math');
    assert.equal(assertSubjectForGrade('science', 'CLASS_10'), 'science');
    assert.equal(assertSubjectForGrade('physics', 'CLASS_11'), 'physics');
    assert.equal(assertSubjectForGrade(undefined, 'CLASS_10'), 'math');
    assert.throws(() => assertSubjectForGrade('physics', 'CLASS_10'), /not available for the selected board and class/);
    assert.throws(() => assertSubjectForGrade('science', 'CLASS_11'), /not available for the selected board and class/);
    assert.throws(() => assertSubjectForGrade('chemistry', 'CLASS_10'), /not available for the selected board and class/);
    assert.equal(assertSubjectForGrade('chemistry', 'CLASS_12'), 'chemistry');
    assert.throws(() => assertSubjectForGrade('history', 'CLASS_10'), /Maths, Science, Physics, Chemistry, or Biology/);
  });
});
