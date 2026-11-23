import type { GameTime, TimelineItem } from '../../bindings';
import { eventBuilder } from '../../test/builders';
import { timelineRows } from './timelineRows';

const time = (day: number, month = 1, year = 1): GameTime => ({
  year,
  month,
  day,
  hour: 0,
  minute: 0,
});
const item = (day: number, month = 1, year = 1): TimelineItem => {
  const event = eventBuilder({ id: `d${day}`, gameDate: time(day, month, year) });
  return { kind: 'event', date: event.gameDate, event };
};
const shape = (items: TimelineItem[], now: GameTime) =>
  timelineRows(items, now).map((r) =>
    r.kind === 'item' && r.item.kind === 'event' ? r.item.event.id : r.kind,
  );

describe('timelineRows', () => {
  const items = [item(2), item(4), item(6)];

  it.each([
    ['before every item', 1, ['now', 'year', 'month', 'd2', 'd4', 'd6']],
    ['between items', 3, ['year', 'month', 'd2', 'now', 'd4', 'd6']],
    ['on an item, which stays above the line', 4, ['year', 'month', 'd2', 'd4', 'now', 'd6']],
    ['after every item', 9, ['year', 'month', 'd2', 'd4', 'd6', 'now']],
  ])('puts the now line %s', (_name, day, expected) => {
    expect(shape(items, time(day))).toEqual(expected);
  });

  it('shows only the now line for an empty timeline', () => {
    expect(shape([], time(1))).toEqual(['now']);
  });

  it('opens a header per new year and per new month', () => {
    expect(shape([item(1), item(2, 2), item(3, 2, 2)], time(1, 1, 9))).toEqual([
      'year',
      'month',
      'd1',
      'month',
      'd2',
      'year',
      'month',
      'd3',
      'now',
    ]);
  });
});
