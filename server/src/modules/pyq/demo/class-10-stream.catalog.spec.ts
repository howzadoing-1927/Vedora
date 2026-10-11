import { cachedDemoReport, CLASS_10_STREAM_QUESTION_ID, demoCatalogForClass, demoSample } from './class-10-stream.catalog';

describe('class 10 stream demo catalog', () => {
  it('is only defined for class 10 and has two sample slots', () => {
    expect(demoCatalogForClass('12')).toBeNull();
    const catalog = demoCatalogForClass('10');
    expect(catalog?.questionId).toBe(CLASS_10_STREAM_QUESTION_ID);
    expect(catalog?.samples.map((sample) => sample.id)).toEqual(['a', 'b']);
  });

  it('returns the same cached report for the same sample id', () => {
    const first = cachedDemoReport('a');
    const second = cachedDemoReport('a');
    expect(first).toEqual(second);
    expect(first?.scorePossible).toBe(5);
    expect(cachedDemoReport('b')?.scoreEarned).not.toBe(first?.scoreEarned);
    expect(demoSample('10', 'missing')).toBeNull();
  });
});
