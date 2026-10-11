import type { Prisma } from '@prisma/client';

// These rows are created from individual uploads rather than published curriculum.
export const publicProblemWhere: Prisma.ProblemWhereInput = {
  NOT: ['Self-added question', 'AI Solve', 'homework:worksheetQuestion:'].map(
    (prefix) => ({ source: { startsWith: prefix } }),
  ),
};

export function visibleProblemWhere(userId?: string): Prisma.ProblemWhereInput {
  return userId ? { OR: [publicProblemWhere, { wrongNotes: { some: { userId } } }, { attempts: { some: { userId } } }] } : publicProblemWhere;
}
