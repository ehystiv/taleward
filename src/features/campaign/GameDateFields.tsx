import { useLingui } from '@lingui/react/macro';
import type { Calendar, GameTime } from '../../bindings';
import { NumberField } from '../../components/NumberField';
import { label, textInput } from '../../components/styles';

interface Props {
  value: GameTime;
  onChange: (value: GameTime) => void;
  calendar: Calendar;
  withTime?: boolean;
  idPrefix: string;
}

const numInput = `${textInput} font-num`;

/** Controlled in-game date (and optionally time) inputs. */
export function GameDateFields({ value, onChange, calendar, withTime = false, idPrefix }: Props) {
  const { t } = useLingui();
  const monthDays = (month: number) => calendar.months[month - 1]?.days ?? value.day;
  const set = (patch: Partial<GameTime>) => onChange({ ...value, ...patch });
  const setMonth = (month: number) => set({ month, day: Math.min(value.day, monthDays(month)) });

  const labelled = (id: string, text: string, input: React.ReactNode) => (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={`${idPrefix}-${id}`} className={label}>
        {text}
      </label>
      {input}
    </div>
  );

  return (
    <div className="flex flex-wrap items-end gap-3">
      {labelled(
        'day',
        t`Day`,
        <NumberField
          id={`${idPrefix}-day`}
          min={1}
          max={monthDays(value.month)}
          value={value.day}
          onChange={(n) => set({ day: n })}
          className={`${numInput} w-20`}
        />,
      )}
      {labelled(
        'month',
        t`Month`,
        <select
          id={`${idPrefix}-month`}
          value={value.month}
          onChange={(e) => setMonth(Number(e.target.value))}
          className={textInput}
        >
          {calendar.months.map((month, i) => (
            <option key={i} value={i + 1}>
              {month.name}
            </option>
          ))}
        </select>,
      )}
      {labelled(
        'year',
        t`Year`,
        <NumberField
          id={`${idPrefix}-year`}
          value={value.year}
          onChange={(n) => set({ year: n })}
          className={`${numInput} w-24`}
        />,
      )}
      {withTime &&
        labelled(
          'hour',
          t`Hour`,
          <NumberField
            id={`${idPrefix}-hour`}
            min={0}
            max={23}
            value={value.hour}
            onChange={(n) => set({ hour: n })}
            className={`${numInput} w-20`}
          />,
        )}
      {withTime &&
        labelled(
          'minute',
          t`Minute`,
          <NumberField
            id={`${idPrefix}-minute`}
            min={0}
            max={59}
            value={value.minute}
            onChange={(n) => set({ minute: n })}
            className={`${numInput} w-20`}
          />,
        )}
    </div>
  );
}
