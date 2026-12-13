import { useLingui } from '@lingui/react/macro';
import { CalendarDays } from 'lucide-react';
import { useState } from 'react';
import { useAdvanceTime, useCampaign } from './api';
import { formatGameTime } from './formatGameTime';
import { TimeDialog } from './TimeDialog';
import { useWeatherOptions } from './weather';

const chip =
  'rounded-sm px-2 py-1 font-num text-xs text-text-secondary hover:bg-active-bg hover:text-gold-light';

/** Header control: current date, time and weather (opens the time dialog) plus quick advance. */
export function TimeControls() {
  const { t } = useLingui();
  const { data: campaign } = useCampaign();
  const advance = useAdvanceTime();
  const { byKind } = useWeatherOptions();
  const [open, setOpen] = useState(false);
  if (!campaign) return null;

  const weather = campaign.weather && campaign.weather.kind !== 'none' ? campaign.weather : null;
  const weatherOption = weather && byKind(weather.kind);
  const dateText = formatGameTime(campaign.gameTime, campaign.calendar, campaign.weekday);

  return (
    <div className="flex min-w-0 items-center gap-2 text-sm text-text-secondary">
      <button
        type="button"
        aria-label={t`Change date, time and weather`}
        onClick={() => setOpen(true)}
        className="flex min-w-0 items-center gap-2 rounded-sm px-2 py-1 hover:bg-active-bg hover:text-gold-light"
      >
        <CalendarDays aria-hidden="true" size={16} className="shrink-0" />
        <span className="truncate font-num" title={dateText}>
          {dateText}
        </span>
        {weatherOption && (
          <span className="flex shrink-0 items-center gap-1" title={weather?.note ?? undefined}>
            <weatherOption.icon aria-hidden="true" size={16} />
            {weatherOption.label}
          </span>
        )}
      </button>
      <div role="group" aria-label={t`Advance time`} className="flex shrink-0 gap-1">
        <button
          type="button"
          className={chip}
          aria-label={t`Advance 1 hour`}
          title={t`Advance 1 hour`}
          onClick={() => advance.mutate(60)}
        >
          {t`+1 hour`}
        </button>
        <button
          type="button"
          className={chip}
          aria-label={t`Advance 1 day`}
          title={t`Advance 1 day`}
          onClick={() => advance.mutate(1440)}
        >
          {t`+1 day`}
        </button>
      </div>
      {open && <TimeDialog onClose={() => setOpen(false)} />}
    </div>
  );
}
