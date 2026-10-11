/**
 * Add concept tags to saved past-paper solutions without re-solving them.
 *
 *   npm -w server run pyq:tag-concepts
 *   npm -w server run pyq:tag-concepts -- --class 10 --limit 2
 */
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { CorrectorService } from '../src/modules/assignment-grading/corrector.service';
import { PyqRepository } from '../src/modules/pyq/pyq.repository';

const PARALLEL = 6;

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

async function mapPool<T>(items: T[], limit: number, task: (item: T) => Promise<void>) {
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const index = next;
      next += 1;
      await task(items[index]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => worker()));
}

async function main() {
  const classArg = arg('--class');
  const classes = classArg === '10' || classArg === '12' ? [classArg] : ['10', '12'];
  const limit = Number(arg('--limit') || 0);
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn', 'log'],
  });
  try {
    const pyq = app.get(PyqRepository);
    const corrector = app.get(CorrectorService);
    for (const classLevel of classes) {
      let rows = await pyq.listUntaggedSolutions(classLevel);
      if (limit > 0) rows = rows.slice(0, limit);
      console.log(`class ${classLevel}: ${rows.length} solutions to tag`);
      await mapPool(rows, PARALLEL, async (row) => {
        const stem = row.contentMd.trim();
        if (!stem) {
          console.warn(`  skip ${row.questionKey}: no question text`);
          return;
        }
        try {
          const tagged = await corrector.tagSolutionConcepts({
            question: stem,
            solution: row.solution,
          });
          const saved = await pyq.saveConceptTags(row.id, tagged);
          console.log(`  ${saved ? 'saved' : 'skipped'} ${row.questionKey} (${tagged.concepts.length} concepts)`);
        } catch (error) {
          console.warn(`  failed ${row.questionKey}: ${(error as Error).message}`);
        }
      });
    }
  } finally {
    await app.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
