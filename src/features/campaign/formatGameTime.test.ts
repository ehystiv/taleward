import { campaignFixture } from '../../test/fixtures';
import { formatGameTime } from './formatGameTime';

describe('formatGameTime', () => {
  it.each([
    [{ year: 1, month: 1, day: 1, hour: 8, minute: 0 }, '1 January 1, 08:00'],
    [{ year: 312, month: 2, day: 17, hour: 23, minute: 5 }, '17 February 312, 23:05'],
    [{ year: 1, month: 9, day: 3, hour: 0, minute: 0 }, '3 9 1, 00:00'],
  ])('formats %j as %s', (time, expected) => {
    expect(formatGameTime(time, campaignFixture.calendar)).toBe(expected);
  });
});
