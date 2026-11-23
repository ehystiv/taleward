import { campaignFixture } from '../../test/fixtures';
import { formatGameDate, formatGameTime } from './formatGameTime';

const { calendar } = campaignFixture;

describe('formatGameDate', () => {
  it.each([
    [{ year: 1, month: 1, day: 1, hour: 8, minute: 0 }, '1 January 1'],
    [{ year: 1, month: 9, day: 3, hour: 0, minute: 0 }, '3 9 1'],
  ])('formats %j as %s', (time, expected) => {
    expect(formatGameDate(time, calendar)).toBe(expected);
  });
});

describe('formatGameTime', () => {
  it.each([
    [{ year: 1, month: 1, day: 1, hour: 8, minute: 0 }, undefined, '1 January 1, 08:00'],
    [{ year: 312, month: 2, day: 17, hour: 23, minute: 5 }, undefined, '17 February 312, 23:05'],
    [{ year: 1, month: 9, day: 3, hour: 0, minute: 0 }, undefined, '3 9 1, 00:00'],
    [{ year: 1, month: 1, day: 1, hour: 8, minute: 0 }, 0, 'Monday, 1 January 1, 08:00'],
    [{ year: 1, month: 1, day: 1, hour: 8, minute: 0 }, 5, '1 January 1, 08:00'],
  ])('formats %j with weekday %s as %s', (time, weekday, expected) => {
    expect(formatGameTime(time, calendar, weekday)).toBe(expected);
  });
});
