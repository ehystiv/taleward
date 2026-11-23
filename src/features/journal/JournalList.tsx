import { useVirtualizer } from '@tanstack/react-virtual';
import { useRef } from 'react';
import { EntityActionsBar } from '../../components/section/EntityActionsBar';
import { EntityImage } from '../../components/section/EntityImage';
import { FavoriteStar } from '../../components/section/FavoriteStar';
import { VIRTUALIZE_OVER } from '../../components/section/GridList';
import type { EntityActions } from '../../components/section/types';
import type { EntitySummary } from '../entities/types';
import { DateBadge } from './DateBadge';
import { compareNewestFirst, journalDateOf } from './journalDate';

const ROW_ESTIMATE = 128;

interface JournalListProps {
  entities: EntitySummary[];
  actions: EntityActions;
  color: string;
}

function Row({
  entity,
  actions,
  color,
}: { entity: EntitySummary } & Omit<JournalListProps, 'entities'>) {
  const date = journalDateOf(entity.data);
  return (
    <div className="grid grid-cols-[6rem_minmax(0,1fr)_auto] items-start gap-4 rounded-md border border-border-faint bg-surface p-3">
      <EntityImage assetId={entity.imageAssetId} color={color} className="aspect-[4/3]" />
      <div className="flex min-w-0 flex-col gap-1">
        {date && <DateBadge date={date} />}
        <button
          type="button"
          onClick={() => actions.open(entity)}
          className="truncate text-left font-display text-base hover:text-gold-light"
          title={entity.name}
        >
          {entity.name}
        </button>
        {entity.excerpt && (
          <p className="line-clamp-2 text-sm text-text-secondary">{entity.excerpt}</p>
        )}
        <EntityActionsBar entity={entity} actions={actions} />
      </div>
      <FavoriteStar
        name={entity.name}
        favorite={entity.favorite}
        onToggle={() => actions.toggleFavorite(entity)}
      />
    </div>
  );
}

/** Entries as rows, newest first; the date decides the order, so there is no manual ordering. */
export function JournalList({ entities, actions, color }: JournalListProps) {
  const sorted = [...entities].sort((a, b) =>
    compareNewestFirst(journalDateOf(a.data), journalDateOf(b.data)),
  );
  return sorted.length > VIRTUALIZE_OVER ? (
    <VirtualRows entities={sorted} actions={actions} color={color} />
  ) : (
    <ul className="flex flex-col gap-3">
      {sorted.map((entity) => (
        <li key={entity.id}>
          <Row entity={entity} actions={actions} color={color} />
        </li>
      ))}
    </ul>
  );
}

function VirtualRows({ entities, actions, color }: JournalListProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  // eslint-disable-next-line react-hooks/incompatible-library -- the result is only used in this component
  const virtualizer = useVirtualizer({
    count: entities.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_ESTIMATE,
    overscan: 4,
  });
  return (
    <div ref={scrollRef} className="max-h-[70vh] overflow-y-auto">
      <ul className="relative w-full" style={{ height: virtualizer.getTotalSize() }}>
        {virtualizer.getVirtualItems().map((row) => {
          const entity = entities[row.index]!;
          return (
            <li
              key={entity.id}
              ref={virtualizer.measureElement}
              data-index={row.index}
              className="absolute left-0 top-0 w-full pb-3"
              style={{ transform: `translateY(${row.start}px)` }}
            >
              <Row entity={entity} actions={actions} color={color} />
            </li>
          );
        })}
      </ul>
    </div>
  );
}
