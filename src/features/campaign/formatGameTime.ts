import type { Calendar, GameTime } from '../../bindings';

const pad = (n: number) => String(n).padStart(2, '0');

/** Formats the in-game date and time, e.g. "1 January 1, 08:00". Month names come from the campaign. */
export function formatGameTime(time: GameTime, calendar: Calendar): string {
  const month = calendar.months[time.month - 1]?.name ?? String(time.month);
  return `${time.day} ${month} ${time.year}, ${pad(time.hour)}:${pad(time.minute)}`;
}
