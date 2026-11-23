import type { EntityData_Serialize, GameTime, JournalDate } from '../../bindings';

/** The date of a journal entity's `data`, or null for any other kind of data. */
export const journalDateOf = (data: EntityData_Serialize): JournalDate | null =>
  data.type === 'journal' ? data.date : null;

/** Negative, zero or positive as `a` is before, at or after `b`. */
export const compareGameTime = (a: GameTime, b: GameTime) =>
  a.year - b.year || a.month - b.month || a.day - b.day || a.hour - b.hour || a.minute - b.minute;

/**
 * Newest first. In-game entries come first, by game time; real-dated entries follow, by date.
 * The two clocks cannot be compared, so they are never interleaved.
 */
export function compareNewestFirst(a: JournalDate | null, b: JournalDate | null): number {
  if (a?.kind === 'game' && b?.kind === 'game') return compareGameTime(b, a);
  if (a?.kind === 'real' && b?.kind === 'real') return b.date.localeCompare(a.date);
  const rank = (d: JournalDate | null) => (d?.kind === 'game' ? 0 : d ? 1 : 2);
  return rank(a) - rank(b);
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Today's local date as `YYYY-MM-DD`, the format of a real journal date. */
export function todayLocal(now: Date = new Date()): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** A real date for the given locale; parsed by parts so the time zone cannot shift the day. */
export function formatRealDate(iso: string, locale: string): string {
  const [year = 0, month = 1, day = 1] = iso.split('-').map(Number);
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(
    new Date(year, month - 1, day),
  );
}
