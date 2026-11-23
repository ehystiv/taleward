import type { Calendar, GameTime } from '../../bindings';
import { weekdayOf } from './weekday';

const calendar: Calendar = {
  months: [
    { name: 'A', days: 10 },
    { name: 'B', days: 5 },
  ],
  weekdays: ['d0', 'd1', 'd2'],
  epochYear: 10,
};
const at = (year: number, month: number, day: number): GameTime => ({
  year,
  month,
  day,
  hour: 0,
  minute: 0,
});

describe('weekdayOf', () => {
  it.each([
    ['the first day of the epoch', at(10, 1, 1), 0],
    ['the next day', at(10, 1, 2), 1],
    ['the weekday cycle wrapping', at(10, 1, 4), 0],
    ['a later month', at(10, 2, 1), 1],
    ['the next year (15 days = 5 cycles)', at(11, 1, 1), 0],
    ['the day before the epoch', at(9, 2, 5), 2],
    ['a year before the epoch', at(8, 1, 2), 1],
  ])('returns the weekday for %s', (_name, time, expected) => {
    expect(weekdayOf(time, calendar)).toBe(expected);
  });
});
