import type { Calendar, GameTime } from '../../bindings';

/** Index into `calendar.weekdays` for a date; mirrors the core (fixed month lengths, no leap years). */
export function weekdayOf(time: GameTime, calendar: Calendar): number {
  const yearDays = calendar.months.reduce((sum, m) => sum + m.days, 0);
  const monthStart = calendar.months.slice(0, time.month - 1).reduce((sum, m) => sum + m.days, 0);
  const days = (time.year - calendar.epochYear) * yearDays + monthStart + time.day - 1;
  const count = calendar.weekdays.length;
  return ((days % count) + count) % count;
}
