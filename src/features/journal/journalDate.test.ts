import type { JournalDate } from '../../bindings';
import { compareNewestFirst, formatRealDate, todayLocal } from './journalDate';

const game = (day: number): JournalDate => ({
  kind: 'game',
  year: 1,
  month: 1,
  day,
  hour: 0,
  minute: 0,
});
const real = (date: string): JournalDate => ({ kind: 'real', date });

describe('compareNewestFirst', () => {
  it.each([
    ['a later game date first', game(9), game(3), -1],
    ['an earlier game date last', game(3), game(9), 1],
    ['a later real date first', real('2026-11-21'), real('2026-01-02'), -1],
    ['game before real', game(1), real('2030-01-01'), -1],
    ['real after game', real('2030-01-01'), game(1), 1],
    ['equal dates tie', game(3), game(3), 0],
    ['a missing date last', null, game(1), 1],
  ])('%s', (_name, a, b, sign) => {
    expect(Math.sign(compareNewestFirst(a, b))).toBe(sign);
  });
});

describe('todayLocal', () => {
  it('pads month and day of the local date', () => {
    expect(todayLocal(new Date(2026, 2, 4))).toBe('2026-03-04');
  });
});

describe('formatRealDate', () => {
  it('formats for the given locale without shifting the day', () => {
    expect(formatRealDate('2026-11-21', 'en')).toBe('Nov 21, 2026');
  });
});
