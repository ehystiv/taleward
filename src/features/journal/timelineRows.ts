import type { GameTime, TimelineItem } from '../../bindings';
import { compareGameTime } from './journalDate';

export type TimelineRow =
  | { kind: 'year'; year: number }
  | { kind: 'month'; year: number; month: number }
  | { kind: 'now' }
  | { kind: 'item'; item: TimelineItem };

/**
 * Flattens the (already sorted) timeline into rows: a header per year and per month, and the
 * "now" line before the first item after `now`. Items at `now` stay above the line.
 */
export function timelineRows(items: TimelineItem[], now: GameTime): TimelineRow[] {
  const rows: TimelineRow[] = [];
  let nowPlaced = false;
  let last: GameTime | null = null;
  for (const item of items) {
    if (!nowPlaced && compareGameTime(item.date, now) > 0) {
      rows.push({ kind: 'now' });
      nowPlaced = true;
    }
    const { year, month } = item.date;
    if (year !== last?.year) rows.push({ kind: 'year', year });
    if (year !== last?.year || month !== last.month) rows.push({ kind: 'month', year, month });
    rows.push({ kind: 'item', item });
    last = item.date;
  }
  if (!nowPlaced) rows.push({ kind: 'now' });
  return rows;
}
