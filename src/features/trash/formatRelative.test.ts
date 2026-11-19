import { formatRelative } from './formatRelative';

const now = Date.parse('2026-11-19T12:00:00Z');

describe('formatRelative', () => {
  it.each([
    ['2026-11-19T11:59:40Z', 'en', 'this minute'],
    ['2026-11-19T10:00:00Z', 'en', '2 hours ago'],
    ['2026-11-18T12:00:00Z', 'en', 'yesterday'],
    ['2026-11-13T12:00:00Z', 'en', '6 days ago'],
    ['2026-08-19T12:00:00Z', 'en', '3 months ago'],
    ['2026-11-19T10:00:00Z', 'it', '2 ore fa'],
  ])('formats %s in %s as "%s"', (iso, locale, expected) => {
    expect(formatRelative(iso, locale, now)).toBe(expected);
  });
});
