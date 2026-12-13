import { Plural, Trans, useLingui } from '@lingui/react/macro';
import { RotateCcw } from 'lucide-react';
import { useState } from 'react';
import type { Calendar } from '../../bindings';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { ghostButton, goldButton, hint, label, panel, textInput } from '../../components/styles';
import { useCampaign, useSetCalendar } from '../campaign/api';
import { newRow, RowList, type Row } from './RowList';

const toRows = (calendar: Calendar) => ({
  months: calendar.months.map((m) => newRow(m.name, m.days)),
  weekdays: calendar.weekdays.map((name) => newRow(name)),
});

export function CalendarPage() {
  const { data: campaign } = useCampaign();
  return (
    <>
      <div>
        <h1 className="text-2xl">
          <Trans>Calendar</Trans>
        </h1>
        <p className="mt-1 text-text-secondary">
          <Trans>
            Months, weekdays and the epoch year of your world. Months keep the same length every
            year.
          </Trans>
        </p>
      </div>
      {campaign && <CalendarForm calendar={campaign.calendar} />}
    </>
  );
}

function CalendarForm({ calendar }: { calendar: Calendar }) {
  const { t } = useLingui();
  const save = useSetCalendar();
  const initial = toRows(calendar);
  const [months, setMonths] = useState<Row[]>(initial.months);
  const [weekdays, setWeekdays] = useState<Row[]>(initial.weekdays);
  const [epochYear, setEpochYear] = useState(calendar.epochYear);
  const [confirmPreset, setConfirmPreset] = useState(false);

  const yearDays = months.reduce((sum, m) => sum + (m.days ?? 0), 0);
  const valid =
    months.every((m) => m.name.trim() && Number.isInteger(m.days) && (m.days ?? 0) >= 1) &&
    weekdays.every((w) => w.name.trim());

  const applyPreset = () => {
    const names = [
      [t`January`, 31],
      [t`February`, 28],
      [t`March`, 31],
      [t`April`, 30],
      [t`May`, 31],
      [t`June`, 30],
      [t`July`, 31],
      [t`August`, 31],
      [t`September`, 30],
      [t`October`, 31],
      [t`November`, 30],
      [t`December`, 31],
    ] as const;
    setMonths(names.map(([name, days]) => newRow(name, days)));
    setWeekdays(
      [t`Monday`, t`Tuesday`, t`Wednesday`, t`Thursday`, t`Friday`, t`Saturday`, t`Sunday`].map(
        (name) => newRow(name),
      ),
    );
    setConfirmPreset(false);
  };

  const onSave = () =>
    save.mutate({
      months: months.map((m) => ({ name: m.name.trim(), days: m.days ?? 0 })),
      weekdays: weekdays.map((w) => w.name.trim()),
      epochYear,
    });

  return (
    <section className={panel}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-num text-sm text-text-secondary">
          <Plural value={months.length} one="# month" other="# months" />
          {' · '}
          <Plural value={yearDays} one="# day a year" other="# days a year" />
        </p>
        <button type="button" className={ghostButton} onClick={() => setConfirmPreset(true)}>
          <RotateCcw aria-hidden="true" size={16} />
          <Trans>Gregorian calendar (preset)</Trans>
        </button>
      </div>
      <div className="grid grid-cols-2 gap-6 max-[760px]:grid-cols-1">
        <div className="flex flex-col gap-2">
          <h2 className={label}>
            <Trans>Months</Trans>
          </h2>
          <RowList
            rows={months}
            onChange={setMonths}
            withDays
            nameLabel={(n) => t`Month ${n} name`}
            addLabel={t`Add month`}
            removeLabel={(name) => t`Remove ${name}`}
          />
        </div>
        <div className="flex flex-col gap-2">
          <h2 className={label}>
            <Trans>Weekdays</Trans>
          </h2>
          <RowList
            rows={weekdays}
            onChange={setWeekdays}
            nameLabel={(n) => t`Weekday ${n} name`}
            addLabel={t`Add weekday`}
            removeLabel={(name) => t`Remove ${name}`}
          />
        </div>
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor="epoch-year" className={label}>
          <Trans>Epoch year</Trans>
        </label>
        <input
          id="epoch-year"
          type="number"
          value={epochYear}
          onChange={(e) =>
            !Number.isNaN(e.target.valueAsNumber) && setEpochYear(e.target.valueAsNumber)
          }
          className={`${textInput} w-32 font-num`}
        />
        <p className={hint}>
          <Trans>The first day of the first month of this year falls on the first weekday.</Trans>
        </p>
      </div>
      <p className={hint}>
        <Trans>
          Changes apply after saving. If the current date no longer exists, it moves to the nearest
          valid one.
        </Trans>
      </p>
      {!valid && (
        <p role="alert" className="text-sm text-danger">
          <Trans>Every month and weekday needs a name, and every month at least 1 day.</Trans>
        </p>
      )}
      <div>
        <button type="button" className={goldButton} disabled={!valid} onClick={onSave}>
          <Trans>Save</Trans>
        </button>
      </div>
      {confirmPreset && (
        <ConfirmDialog
          title={t`Replace with the Gregorian calendar?`}
          description={t`Your months and weekdays will be replaced by the 12 months and 7 weekdays of the Gregorian calendar. Nothing changes until you save.`}
          confirmLabel={t`Replace`}
          onConfirm={applyPreset}
          onCancel={() => setConfirmPreset(false)}
        />
      )}
    </section>
  );
}
