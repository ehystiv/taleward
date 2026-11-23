import { Trans, useLingui } from '@lingui/react/macro';
import { RadioGroup } from 'radix-ui';
import { useState } from 'react';
import type { Campaign_Serialize, GameTime, WeatherKind } from '../../bindings';
import { Modal } from '../../components/Modal';
import { ghostButton, goldButton, label, textInput } from '../../components/styles';
import { useCampaign, useSetGameTime, useSetWeather } from './api';
import { GameDateFields } from './GameDateFields';
import { useWeatherOptions } from './weather';
import { weekdayOf } from './weekday';

const sameTime = (a: GameTime, b: GameTime) =>
  a.year === b.year &&
  a.month === b.month &&
  a.day === b.day &&
  a.hour === b.hour &&
  a.minute === b.minute;

/** Dialog to set the in-game date, time and weather. */
export function TimeDialog({ onClose }: { onClose: () => void }) {
  const { data: campaign } = useCampaign();
  if (!campaign) return null;
  return <TimeForm campaign={campaign} onClose={onClose} />;
}

function TimeForm({ campaign, onClose }: { campaign: Campaign_Serialize; onClose: () => void }) {
  const { t } = useLingui();
  const { options } = useWeatherOptions();
  const setTime = useSetGameTime();
  const setWeather = useSetWeather();
  const { calendar } = campaign;
  const [time, setTimeValue] = useState(campaign.gameTime);
  const [kind, setKind] = useState<WeatherKind>(campaign.weather?.kind ?? 'none');
  const [note, setNote] = useState(campaign.weather?.note ?? '');

  const weatherChanged =
    kind !== (campaign.weather?.kind ?? 'none') || note !== (campaign.weather?.note ?? '');
  const weekday = calendar.weekdays[weekdayOf(time, calendar)];

  const save = async () => {
    try {
      if (!sameTime(time, campaign.gameTime)) await setTime.mutateAsync(time);
      if (weatherChanged) {
        await setWeather.mutateAsync(kind === 'none' ? null : { kind, note: note.trim() || null });
      }
      onClose();
    } catch {
      // The mutation hooks already show the error as a toast; keep the dialog open.
    }
  };

  return (
    <Modal
      title={t`Date, time and weather`}
      size="sm"
      onClose={onClose}
      footer={
        <>
          <button type="button" className={`${goldButton} ml-auto`} onClick={save}>
            <Trans>Save</Trans>
          </button>
          <button type="button" className={ghostButton} onClick={onClose}>
            <Trans>Cancel</Trans>
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <GameDateFields
            idPrefix="time"
            calendar={calendar}
            value={time}
            onChange={setTimeValue}
            withTime
          />
          <p className="text-sm italic text-text-secondary" aria-live="polite">
            {weekday}
          </p>
        </div>
        <div className="flex flex-col gap-2">
          <span id="weather-label" className={label}>
            <Trans>Weather</Trans>
          </span>
          <RadioGroup.Root
            aria-labelledby="weather-label"
            value={kind}
            onValueChange={(v) => setKind(v as WeatherKind)}
            className="grid grid-cols-2 gap-2"
          >
            {options.map(({ kind: k, label: text, icon: Icon }) => (
              <RadioGroup.Item
                key={k}
                value={k}
                className="flex items-center gap-2 rounded-sm border border-border-subtle px-3 py-2 text-text-secondary hover:border-gold aria-checked:border-gold aria-checked:bg-active-bg aria-checked:text-gold-light"
              >
                <Icon aria-hidden="true" size={16} />
                {text}
              </RadioGroup.Item>
            ))}
          </RadioGroup.Root>
        </div>
        {kind !== 'none' && (
          <div className="flex flex-col gap-1">
            <label htmlFor="weather-note" className={label}>
              <Trans>Note</Trans>
            </label>
            <input
              id="weather-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={t`e.g. a cold drizzle`}
              className={textInput}
            />
          </div>
        )}
      </div>
    </Modal>
  );
}
