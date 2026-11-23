import { useLingui } from '@lingui/react/macro';
import { CalendarDays, Hourglass } from 'lucide-react';
import type { JournalDate } from '../../bindings';
import { useCampaign } from '../campaign/api';
import { formatGameDate } from '../campaign/formatGameTime';
import { formatRealDate } from './journalDate';

/** An in-game date in gold with an hourglass, or a real date in muted text with a calendar. */
export function DateBadge({ date, large = false }: { date: JournalDate; large?: boolean }) {
  const { i18n } = useLingui();
  const calendar = useCampaign().data?.calendar;
  const size = large ? 18 : 14;
  const base = `inline-flex items-center gap-1.5 font-num ${large ? 'text-base' : 'text-sm'}`;
  if (date.kind === 'game') {
    return (
      <span className={`${base} text-gold`}>
        <Hourglass aria-hidden="true" size={size} />
        {calendar ? formatGameDate(date, calendar) : ''}
      </span>
    );
  }
  return (
    <span className={`${base} text-text-muted`}>
      <CalendarDays aria-hidden="true" size={size} />
      {formatRealDate(date.date, i18n.locale)}
    </span>
  );
}
