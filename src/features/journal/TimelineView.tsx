import { useLingui } from '@lingui/react/macro';
import { BookOpen, Plus } from 'lucide-react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { useRef, useState, type ReactNode } from 'react';
import type { Calendar, Event, GameTime, TimelineItem } from '../../bindings';
import { VIRTUALIZE_OVER } from '../../components/section/GridList';
import { useSectionApi } from '../../components/section/SectionApi';
import { ghostButton } from '../../components/styles';
import { useCampaign } from '../campaign/api';
import { formatGameTime } from '../campaign/formatGameTime';
import { useJournalTimeline } from './api';
import { EventDialog } from './EventDialog';
import { eventKindClasses, useEventKindLabels } from './eventKinds';
import { compareGameTime } from './journalDate';
import { timelineRows, type TimelineRow } from './timelineRows';

const itemButton =
  'flex w-full items-center gap-3 rounded-sm px-2 py-1.5 text-left hover:bg-active-bg';

interface ItemProps {
  overdue: boolean;
  calendar: Calendar;
  onEdit: () => void;
}

function EventItem({ event, overdue, calendar, onEdit }: ItemProps & { event: Event }) {
  const { t } = useLingui();
  const kindLabels = useEventKindLabels();
  const classes = eventKindClasses[event.kind];
  return (
    <button type="button" className={itemButton} onClick={onEdit}>
      <span aria-hidden="true" className={`size-3 shrink-0 rotate-45 ${classes.fill}`} />
      <span
        className={`w-44 shrink-0 whitespace-nowrap font-num text-sm ${overdue ? 'text-danger' : 'text-text-muted'}`}
      >
        {formatGameTime(event.gameDate, calendar)}
      </span>
      <span className={`min-w-0 flex-1 break-words ${overdue ? 'text-danger' : ''}`}>
        {event.title}
      </span>
      <span
        className={`shrink-0 rounded-sm border px-1.5 font-display text-xs [font-variant:small-caps] ${classes.badge}`}
      >
        {kindLabels[event.kind]}
      </span>
      {overdue && <span className="sr-only">{t`Overdue`}</span>}
    </button>
  );
}

/** In-game entries and events oldest first, grouped by year and month, around the "now" line. */
export function TimelineView() {
  const { t } = useLingui();
  const api = useSectionApi();
  const campaign = useCampaign().data;
  const items = useJournalTimeline().data;
  // `null` is closed, `'new'` creates an event.
  const [editing, setEditing] = useState<Event | 'new' | null>(null);
  if (!campaign) return null;
  const { calendar, gameTime: now, weekday } = campaign;

  const monthName = (month: number) => calendar.months[month - 1]?.name ?? String(month);
  const overdue = (item: TimelineItem) =>
    item.kind === 'event' && item.event.kind === 'deadline' && compareGameTime(item.date, now) < 0;

  function renderRow(row: TimelineRow) {
    switch (row.kind) {
      case 'year':
        return <div className="mt-3 font-display text-lg text-gold">{t`Year ${row.year}`}</div>;
      case 'month':
        return (
          <div className="mt-1 font-display text-sm text-text-secondary">
            {monthName(row.month)}
          </div>
        );
      case 'now':
        return <NowLine now={now} calendar={calendar} weekday={weekday} />;
      case 'item': {
        const { item } = row;
        return item.kind === 'event' ? (
          <EventItem
            event={item.event}
            overdue={overdue(item)}
            calendar={calendar}
            onEdit={() => setEditing(item.event)}
          />
        ) : (
          <button type="button" className={itemButton} onClick={() => api.open(item.entry.id)}>
            <BookOpen aria-hidden="true" size={14} className="shrink-0 text-cat-journal" />
            <span className="w-44 shrink-0 whitespace-nowrap font-num text-sm text-text-muted">
              {formatGameTime(item.date, calendar)}
            </span>
            <span className="min-w-0 flex-1 break-words">{item.entry.name}</span>
          </button>
        );
      }
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-4">
          <h3 className="text-lg">{t`Timeline`}</h3>
          <button type="button" className={ghostButton} onClick={() => setEditing('new')}>
            <Plus aria-hidden="true" size={16} />
            {t`New event`}
          </button>
        </div>
        <p className="text-sm text-text-muted">{t`In-game journal entries and events, oldest first.`}</p>
      </div>
      {!items ? null : items.length === 0 ? (
        <p className="italic text-text-secondary">
          {t`The timeline is empty. Add an event or an in-game journal entry.`}{' '}
          {t`Entries with a real date are not shown here.`}
        </p>
      ) : (
        <TimelineRows rows={timelineRows(items, now)} renderRow={renderRow} />
      )}
      {editing && (
        <EventDialog
          event={editing === 'new' ? null : editing}
          calendar={calendar}
          now={now}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

function NowLine({
  now,
  calendar,
  weekday,
}: {
  now: GameTime;
  calendar: Calendar;
  weekday: number;
}) {
  const { t } = useLingui();
  return (
    <div className="my-2 flex items-center gap-3 text-gold">
      <span aria-hidden="true" className="h-px flex-1 bg-gold" />
      <span className="font-display text-sm">{t`Now · ${formatGameTime(now, calendar, weekday)}`}</span>
      <span aria-hidden="true" className="h-px flex-1 bg-gold" />
    </div>
  );
}

const rowKey = (row: TimelineRow) => {
  switch (row.kind) {
    case 'year':
      return `y${row.year}`;
    case 'month':
      return `m${row.year}-${row.month}`;
    case 'now':
      return 'now';
    case 'item':
      return row.item.kind === 'event' ? row.item.event.id : row.item.entry.id;
  }
};

interface RowsProps {
  rows: TimelineRow[];
  renderRow: (row: TimelineRow) => ReactNode;
}

/** The rows as a list; only the visible ones are rendered when the timeline is long. */
function TimelineRows({ rows, renderRow }: RowsProps) {
  const { t } = useLingui();
  const scrollRef = useRef<HTMLDivElement>(null);
  const virtual = rows.length > VIRTUALIZE_OVER;
  // eslint-disable-next-line react-hooks/incompatible-library -- the result is only used in this component
  const virtualizer = useVirtualizer({
    count: virtual ? rows.length : 0,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 36,
    overscan: 8,
  });
  if (!virtual) {
    return (
      <ul aria-label={t`Timeline`} className="flex flex-col gap-0.5">
        {rows.map((row) => (
          <li key={rowKey(row)}>{renderRow(row)}</li>
        ))}
      </ul>
    );
  }
  return (
    <div ref={scrollRef} className="max-h-[70vh] overflow-y-auto">
      <ul
        aria-label={t`Timeline`}
        className="relative w-full"
        style={{ height: virtualizer.getTotalSize() }}
      >
        {virtualizer.getVirtualItems().map((item) => {
          const row = rows[item.index]!;
          return (
            <li
              key={rowKey(row)}
              ref={virtualizer.measureElement}
              data-index={item.index}
              className="absolute left-0 top-0 w-full"
              style={{ transform: `translateY(${item.start}px)` }}
            >
              {renderRow(row)}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
