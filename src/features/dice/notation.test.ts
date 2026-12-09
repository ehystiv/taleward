import { formatResult, hasDice, toNotations, type DiceCounts } from './notation';

describe('toNotations', () => {
  it.each<[string, DiceCounts, string[]]>([
    ['nothing selected', {}, []],
    ['one die', { 20: 1 }, ['1d20']],
    ['several dice in die order', { 20: 1, 6: 2, 100: 3 }, ['2d6', '1d20', '3d100']],
    ['a zero count', { 6: 0, 8: 1 }, ['1d8']],
  ])('lists %s', (_name, counts, expected) => {
    expect(toNotations(counts)).toEqual(expected);
  });
});

describe('formatResult', () => {
  it.each<[string, DiceCounts, number[], string]>([
    ['one die', { 20: 1 }, [17], '1d20 = 17'],
    ['mixed dice', { 6: 2, 20: 1 }, [3, 5, 9], '2d6 + 1d20 = 17'],
  ])('shows the expression and total for %s', (_name, counts, values, expected) => {
    expect(
      formatResult(
        counts,
        values.map((value) => ({ sides: 6, value })),
      ),
    ).toBe(expected);
  });
});

describe('hasDice', () => {
  it.each<[DiceCounts, boolean]>([
    [{}, false],
    [{ 4: 0 }, false],
    [{ 4: 1 }, true],
  ])('%j is %s', (counts, expected) => {
    expect(hasDice(counts)).toBe(expected);
  });
});
