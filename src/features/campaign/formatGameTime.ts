import type { Calendar, GameTime } from '../../bindings';

const pad = (n: number) => String(n).padStart(2, '0');

/** Formats the in-game date, e.g. "14 Highsun 1492". Month names come from the campaign. */
export function formatGameDate(time: GameTime, calendar: Calendar): string {
  const month = calendar.months[time.month - 1]?.name ?? String(time.month);
  return `${time.day} ${month} ${time.year}`;
}

/** Formats date and time, e.g. "Moonday, 14 Highsun 1492, 09:30"; `weekday` indexes `calendar.weekdays`. */
export function formatGameTime(time: GameTime, calendar: Calendar, weekday?: number): string {
  const day = weekday === undefined ? undefined : calendar.weekdays[weekday];
  const date = `${formatGameDate(time, calendar)}, ${pad(time.hour)}:${pad(time.minute)}`;
  return day ? `${day}, ${date}` : date;
}
