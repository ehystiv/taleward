import { useLingui } from '@lingui/react/macro';
import { Clock, Plus } from 'lucide-react';
import { useState } from 'react';
import { ghostButton, label } from '../../components/styles';
import { useAdvanceTime, useCampaign } from '../campaign/api';
import { formatGameDate } from '../campaign/formatGameTime';
import { TimeDialog } from '../campaign/TimeDialog';
import { useWeatherOptions } from '../campaign/weather';

const pad = (n: number) => String(n).padStart(2, '0');

/** The in-game clock with its weather (opens the time dialog) and quick advance buttons. */
export function TimeStrip() {
  const { t } = useLingui();
  const { data: campaign } = useCampaign();
  const advance = useAdvanceTime();
  const { byKind } = useWeatherOptions();
  const [open, setOpen] = useState(false);
  if (!campaign) return null;

  const { calendar, gameTime } = campaign;
  const weekday = calendar.weekdays[campaign.weekday];
  const weather = campaign.weather && campaign.weather.kind !== 'none' ? campaign.weather : null;
  const weatherOption = weather && byKind(weather.kind);

  return (
    <section
      aria-label={t`In-game time`}
      className="flex flex-wrap items-center justify-between gap-4 rounded-md border border-border-faint bg-surface p-4"
    >
      <div className="flex min-w-0 flex-col gap-2">
        <span className={label}>{t`In-game date`}</span>
        <button
          type="button"
          aria-label={t`Change date, time and weather`}
          onClick={() => setOpen(true)}
          className="flex flex-col items-start gap-2 rounded-sm text-left hover:text-gold-light"
        >
          <span className="font-display text-xl text-gold-light">
            {weekday ? `${weekday}, ` : ''}
            {formatGameDate(gameTime, calendar)}
          </span>
          <span className="flex flex-wrap items-center gap-x-4 gap-y-1 text-text-secondary">
            <span className="inline-flex items-center gap-2 font-num text-text">
              <Clock aria-hidden="true" size={16} />
              {pad(gameTime.hour)}:{pad(gameTime.minute)}
            </span>
            {weatherOption && (
              <span className="inline-flex items-center gap-2" title={weather?.note ?? undefined}>
                <weatherOption.icon aria-hidden="true" size={16} />
                {weatherOption.label}
              </span>
            )}
          </span>
        </button>
      </div>
      <div role="group" aria-label={t`Advance time`} className="flex flex-wrap items-center gap-2">
        <span className={label}>{t`Advance`}</span>
        <button type="button" className={ghostButton} onClick={() => advance.mutate(60)}>
          <Plus aria-hidden="true" size={16} />
          {t`1 hour`}
        </button>
        <button type="button" className={ghostButton} onClick={() => advance.mutate(1440)}>
          <Plus aria-hidden="true" size={16} />
          {t`1 day`}
        </button>
      </div>
      {open && <TimeDialog onClose={() => setOpen(false)} />}
    </section>
  );
}
