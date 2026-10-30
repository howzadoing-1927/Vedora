import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { vedoraPracticePath } from './student-onboarding.ts';

describe('vedoraPracticePath', () => {
  it('sends Class 9 to the chosen subject practice page', () => {
    assert.equal(vedoraPracticePath('CLASS_9', 'practice', 'physics'), '/app/study/9/physics/practice');
    assert.equal(vedoraPracticePath('CLASS_9', 'pyqs', 'physics'), '/app/study/9/physics/practice');
    assert.equal(
      vedoraPracticePath('CLASS_9', 'personalized', 'physics'),
      '/app/study/9/physics/personalized',
    );
    assert.equal(vedoraPracticePath('CLASS_9', 'practice', 'science'), '/app/study/9/science/practice');
    assert.equal(vedoraPracticePath('CLASS_9', 'practice', 'maths'), '/app/study/9/maths/practice');
    assert.equal(
      vedoraPracticePath('CLASS_9', 'personalized', 'maths'),
      '/app/study/9/maths/personalized',
    );
  });

  it('keeps Class 10 and 12 on past papers', () => {
    assert.equal(vedoraPracticePath('CLASS_10', 'pyqs'), '/app/study/10/maths/pyqs');
    assert.equal(vedoraPracticePath('CLASS_12', 'pyqs', 'physics'), '/app/study/12/physics/pyqs');
    assert.equal(vedoraPracticePath('CLASS_6', 'pyqs', 'science'), '/app/study/6/science/practice');
    assert.equal(vedoraPracticePath('CLASS_11', 'practice', 'biology'), '/app/study/11/biology/practice');
    assert.equal(
      vedoraPracticePath('CLASS_12', 'personalized', 'maths'),
      '/app/study/12/maths/personalized',
    );
  });
});
