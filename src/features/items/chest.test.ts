import { itemBuilder, summaryOf } from '../../test/builders';
import { chestSummary, isInChest } from './chest';
import { formatAmount, formatValue } from './itemValue';

const item = (data: Record<string, unknown>) => {
  const base = itemBuilder();
  return summaryOf({ ...base, data: { ...base.data, ...data } as typeof base.data });
};

describe('chestSummary', () => {
  it('totals value and weight and counts items without a value', () => {
    const items = [
      item({ value: 400, weight: 10.5 }),
      item({ value: 12, weight: null }),
      item({ value: null, weight: 8 }),
    ];

    expect(chestSummary(items)).toEqual({ totalValue: 412, totalWeight: 18.5, withoutValue: 1 });
  });

  it('is zero for an empty chest', () => {
    expect(chestSummary([])).toEqual({ totalValue: 0, totalWeight: 0, withoutValue: 0 });
  });
});

describe('isInChest', () => {
  it.each([
    [true, true],
    [false, false],
  ])('reads in_party_chest %s', (flag, expected) => {
    expect(isInChest(item({ in_party_chest: flag }))).toBe(expected);
  });
});

describe('item value formatting', () => {
  it.each([
    [250, 'gp', '250 gp'],
    [0.30000000000000004, 'cr', '0.3 cr'],
    [null, 'gp', '—'],
  ])('formats %s with "%s" as %s', (value, currency, expected) => {
    expect(formatValue(value, currency)).toBe(expected);
  });

  it('rounds sums to two decimals', () => {
    expect(formatAmount(0.1 * 3)).toBe('0.3');
  });
});
