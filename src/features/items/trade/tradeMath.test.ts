import { judgeTrade, rowTotal, sideTotal, type OfferRow } from './tradeMath';

const row = (quantity: number, price: number): OfferRow => ({
  id: 'r',
  itemId: null,
  label: 'Row',
  quantity,
  price,
});

describe('trade totals', () => {
  it('multiplies quantity by price per row and sums a side', () => {
    expect(rowTotal(row(3, 12))).toBe(36);
    expect(sideTotal([row(3, 12), row(1, 110)])).toBe(146);
    expect(sideTotal([])).toBe(0);
  });
});

describe('judgeTrade', () => {
  it('does not judge when both sides are empty or zero', () => {
    expect(judgeTrade(0, 0)).toEqual({ kind: 'undecided' });
  });

  it.each([
    ['equal sides', 100, 100, 'fair'],
    ['exactly 10% of the larger side', 90, 100, 'fair'],
    ['exactly 10%, received larger', 100, 110, 'fair'],
    ['just over 10%', 89.9, 100, 'uneven'],
    ['one side empty', 0, 50, 'uneven'],
    ['float noise at the boundary', 0.27, 0.3, 'fair'],
    ['the mockup example', 146, 150, 'fair'],
    ['a large gap', 60, 150, 'uneven'],
  ])('%s: %i / %i is %s', (_name, offered, received, kind) => {
    expect(judgeTrade(offered, received).kind).toBe(kind);
  });

  it.each([
    [60, 150, 90, 'players'],
    [150, 60, 90, 'others'],
    [100, 100, 0, null],
  ])('says who gains for %i / %i', (offered, received, difference, gainer) => {
    expect(judgeTrade(offered, received)).toMatchObject({ difference, gainer });
  });
});
