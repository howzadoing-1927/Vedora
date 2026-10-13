export type CbseUnitWeightage = {
  roman: string;
  name: string;
  marks: number;
  totalMarks: 80;
};

type UnitDef = CbseUnitWeightage & {
  order: number;
  chapterNumbers: number[];
  titles: string[];
};

const TOTAL_MARKS = 80 as const;

const CLASS_10: UnitDef[] = [
  {
    order: 1,
    roman: 'I',
    name: 'Number Systems (Real Numbers)',
    marks: 6,
    totalMarks: TOTAL_MARKS,
    chapterNumbers: [1],
    titles: ['real numbers', 'number systems'],
  },
  {
    order: 2,
    roman: 'II',
    name: 'Algebra',
    marks: 20,
    totalMarks: TOTAL_MARKS,
    chapterNumbers: [2, 3, 4, 5],
    titles: [
      'polynomials',
      'pair of linear equations in two variables',
      'pair of linear equations',
      'linear equations in two variables',
      'linear equations',
      'quadratic equations',
      'arithmetic progressions',
      'arithmetic progression',
    ],
  },
  {
    order: 3,
    roman: 'III',
    name: 'Coordinate Geometry',
    marks: 6,
    totalMarks: TOTAL_MARKS,
    chapterNumbers: [7],
    titles: ['coordinate geometry'],
  },
  {
    order: 4,
    roman: 'IV',
    name: 'Geometry',
    marks: 15,
    totalMarks: TOTAL_MARKS,
    chapterNumbers: [6, 10],
    titles: ['triangles', 'triangles similarity', 'circles'],
  },
  {
    order: 5,
    roman: 'V',
    name: 'Trigonometry',
    marks: 12,
    totalMarks: TOTAL_MARKS,
    chapterNumbers: [8, 9],
    titles: [
      'introduction to trigonometry',
      'intro to trigonometry',
      'some applications of trigonometry',
      'applications of trigonometry',
      'heights and distances',
      'heights distances',
    ],
  },
  {
    order: 6,
    roman: 'VI',
    name: 'Mensuration',
    marks: 10,
    totalMarks: TOTAL_MARKS,
    chapterNumbers: [11, 12],
    titles: [
      'areas related to circles',
      'surface areas and volumes',
      'surface area and volume',
    ],
  },
  {
    order: 7,
    roman: 'VII',
    name: 'Statistics and Probability',
    marks: 11,
    totalMarks: TOTAL_MARKS,
    chapterNumbers: [13, 14],
    titles: ['statistics', 'probability'],
  },
];

const CLASS_12: UnitDef[] = [
  {
    order: 1,
    roman: 'I',
    name: 'Relations and Functions',
    marks: 8,
    totalMarks: TOTAL_MARKS,
    chapterNumbers: [1, 2],
    titles: ['relations and functions', 'inverse trigonometric functions', 'inverse trigonometry'],
  },
  {
    order: 2,
    roman: 'II',
    name: 'Algebra',
    marks: 10,
    totalMarks: TOTAL_MARKS,
    chapterNumbers: [3, 4],
    titles: ['matrices', 'determinants'],
  },
  {
    order: 3,
    roman: 'III',
    name: 'Calculus',
    marks: 35,
    totalMarks: TOTAL_MARKS,
    chapterNumbers: [5, 6, 7, 8, 9],
    titles: [
      'continuity and differentiability',
      'application of derivatives',
      'applications of derivatives',
      'application of integrals',
      'applications of integrals',
      'integrals',
      'differential equations',
    ],
  },
  {
    order: 4,
    roman: 'IV',
    name: 'Vectors and Three-Dimensional Geometry',
    marks: 14,
    totalMarks: TOTAL_MARKS,
    chapterNumbers: [10, 11],
    titles: [
      'vector algebra',
      'vectors',
      'three dimensional geometry',
      '3d geometry',
    ],
  },
  {
    order: 5,
    roman: 'V',
    name: 'Linear Programming',
    marks: 5,
    totalMarks: TOTAL_MARKS,
    chapterNumbers: [12],
    titles: ['linear programming'],
  },
  {
    order: 6,
    roman: 'VI',
    name: 'Probability',
    marks: 8,
    totalMarks: TOTAL_MARKS,
    chapterNumbers: [13],
    titles: ['probability'],
  },
];

function unitsForClass(classLevel: string): UnitDef[] {
  if (classLevel === '10') return CLASS_10;
  if (classLevel === '12') return CLASS_12;
  return [];
}

export function normalizeChapterTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function publicUnit(unit: UnitDef): CbseUnitWeightage {
  return {
    roman: unit.roman,
    name: unit.name,
    marks: unit.marks,
    totalMarks: unit.totalMarks,
  };
}

function titleMatches(normalized: string, alias: string): boolean {
  if (normalized === alias) return true;
  if (normalized.startsWith(`${alias} `) || normalized.endsWith(` ${alias}`)) return true;
  return normalized.includes(` ${alias} `);
}

export function cbseUnitForChapter(
  classLevel: string,
  chapterNumber: number | null | undefined,
  title: string,
): CbseUnitWeightage | undefined {
  const units = unitsForClass(classLevel);
  if (!units.length) return undefined;
  const normalized = normalizeChapterTitle(title);
  if (normalized) {
    const aliases = units
      .flatMap((unit) => unit.titles.map((alias) => ({ alias, unit })))
      .sort((a, b) => b.alias.length - a.alias.length);
    const hit = aliases.find(({ alias }) => titleMatches(normalized, alias));
    if (hit) return publicUnit(hit.unit);
  }
  const number = Number(chapterNumber);
  if (Number.isFinite(number) && number > 0) {
    const byNumber = units.find((unit) => unit.chapterNumbers.includes(number));
    if (byNumber) return publicUnit(byNumber);
  }
  return undefined;
}

export function unitSortKey(unit?: CbseUnitWeightage | null): number {
  if (!unit) return 99;
  const map: Record<string, number> = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7 };
  return map[unit.roman] ?? 98;
}
