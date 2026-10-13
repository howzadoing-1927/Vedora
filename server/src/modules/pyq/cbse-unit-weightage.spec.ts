import { cbseUnitForChapter, normalizeChapterTitle, unitSortKey } from './cbse-unit-weightage';

describe('cbseUnitForChapter', () => {
  it('maps Class 10 Real Numbers by number and title', () => {
    expect(cbseUnitForChapter('10', 1, 'Real Numbers')).toEqual({
      roman: 'I',
      name: 'Number Systems (Real Numbers)',
      marks: 6,
      totalMarks: 80,
    });
  });

  it('maps Class 10 algebra aliases, including linear equations', () => {
    expect(cbseUnitForChapter('10', null, 'Pair of Linear Equations in Two Variables')?.roman).toBe('II');
    expect(cbseUnitForChapter('10', 4, 'Quadratic Equations')?.marks).toBe(20);
    expect(cbseUnitForChapter('10', 5, 'Arithmetic Progressions')?.name).toBe('Algebra');
  });

  it('keeps Coordinate Geometry as unit III even though it is chapter 7', () => {
    expect(cbseUnitForChapter('10', 7, 'Coordinate Geometry')).toEqual({
      roman: 'III',
      name: 'Coordinate Geometry',
      marks: 6,
      totalMarks: 80,
    });
  });

  it('maps trigonometry applications by title', () => {
    expect(cbseUnitForChapter('10', null, 'Some Applications of Trigonometry')?.roman).toBe('V');
    expect(cbseUnitForChapter('10', 9, 'Heights & Distances')?.marks).toBe(12);
  });

  it('does not treat Linear Programming as Class 10 algebra', () => {
    expect(cbseUnitForChapter('10', null, 'Linear Programming')).toBeUndefined();
  });

  it('does not treat Areas Related to Circles as Geometry (Circles)', () => {
    expect(cbseUnitForChapter('10', null, 'Areas Related to Circles')?.roman).toBe('VI');
    expect(cbseUnitForChapter('10', 10, 'Circles')?.roman).toBe('IV');
  });

  it('maps Class 12 Inverse Trigonometric Functions into Relations and Functions', () => {
    expect(cbseUnitForChapter('12', 2, 'Inverse Trigonometric Functions')).toEqual({
      roman: 'I',
      name: 'Relations and Functions',
      marks: 8,
      totalMarks: 80,
    });
  });

  it('distinguishes Integrals from Application of Integrals by title length', () => {
    expect(cbseUnitForChapter('12', null, 'Integrals')?.roman).toBe('III');
    expect(cbseUnitForChapter('12', null, 'Application of Integrals')?.roman).toBe('III');
    expect(cbseUnitForChapter('12', 8, 'Applications of Integrals')?.marks).toBe(35);
  });

  it('maps Linear Programming and Probability on Class 12', () => {
    expect(cbseUnitForChapter('12', 12, 'Linear Programming')?.marks).toBe(5);
    expect(cbseUnitForChapter('12', 13, 'Probability')?.roman).toBe('VI');
  });

  it('prefers title over a shifted Class 10 chapter number', () => {
    expect(cbseUnitForChapter('10', 13, 'Surface Areas and Volumes')?.roman).toBe('VI');
    expect(cbseUnitForChapter('10', 12, 'Areas Related to Circles')?.roman).toBe('VI');
    expect(cbseUnitForChapter('10', 14, 'Statistics')?.roman).toBe('VII');
    expect(cbseUnitForChapter('10', 15, 'Probability')?.roman).toBe('VII');
  });

  it('leaves unknown chapters unmatched', () => {
    expect(cbseUnitForChapter('10', null, 'Constructions')).toBeUndefined();
    expect(cbseUnitForChapter('12', 99, 'Made-up Chapter')).toBeUndefined();
    expect(cbseUnitForChapter('11', 1, 'Sets')).toBeUndefined();
  });

  it('sorts units in catalog order with unmatched last', () => {
    expect(unitSortKey({ roman: 'I', name: 'A', marks: 6, totalMarks: 80 })).toBe(1);
    expect(unitSortKey({ roman: 'VII', name: 'B', marks: 11, totalMarks: 80 })).toBe(7);
    expect(unitSortKey(undefined)).toBe(99);
  });

  it('normalizes ampersands in titles', () => {
    expect(normalizeChapterTitle('Heights & Distances')).toBe('heights and distances');
  });
});
