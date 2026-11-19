import { SortableContext, rectSortingStrategy } from '@dnd-kit/sortable';
import { useVirtualizer } from '@tanstack/react-virtual';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { EntitySummary } from '../../features/entities/types';
import { EntityCard } from './EntityCard';
import type { EntityActions } from './types';

/** Above this many cards only the visible rows are rendered (CLAUDE.md). */
export const VIRTUALIZE_OVER = 200;
const CARD_MIN_WIDTH = 208;
const GAP = 16;
const ROW_ESTIMATE = 300;

interface CardGridProps {
  entities: EntitySummary[];
  color: string;
  renderMeta: (entity: EntitySummary) => ReactNode;
  actions: EntityActions;
  reorderable: boolean;
}

export function CardGrid(props: CardGridProps) {
  const ids = props.entities.map((e) => e.id);
  return (
    <SortableContext items={ids} strategy={rectSortingStrategy}>
      {ids.length > VIRTUALIZE_OVER ? <VirtualGrid {...props} /> : <PlainGrid {...props} />}
    </SortableContext>
  );
}

function card({ color, renderMeta, actions, reorderable }: CardGridProps, entity: EntitySummary) {
  return (
    <EntityCard
      key={entity.id}
      entity={entity}
      color={color}
      meta={renderMeta(entity)}
      actions={actions}
      reorderable={reorderable}
    />
  );
}

function PlainGrid(props: CardGridProps) {
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-4">
      {props.entities.map((entity) => card(props, entity))}
    </div>
  );
}

function VirtualGrid(props: CardGridProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const measure = () => setWidth(el.clientWidth);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const columns = Math.max(1, Math.floor((width + GAP) / (CARD_MIN_WIDTH + GAP)));
  const rows = Math.ceil(props.entities.length / columns);
  // eslint-disable-next-line react-hooks/incompatible-library -- the result is only used in this component
  const virtualizer = useVirtualizer({
    count: rows,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_ESTIMATE,
    overscan: 2,
  });

  return (
    <div ref={scrollRef} className="max-h-[70vh] overflow-y-auto">
      <div className="relative w-full" style={{ height: virtualizer.getTotalSize() }}>
        {virtualizer.getVirtualItems().map((row) => (
          <div
            key={row.key}
            ref={virtualizer.measureElement}
            data-index={row.index}
            className="absolute left-0 top-0 grid w-full gap-4 pb-4"
            style={{
              transform: `translateY(${row.start}px)`,
              gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
            }}
          >
            {props.entities
              .slice(row.index * columns, (row.index + 1) * columns)
              .map((entity) => card(props, entity))}
          </div>
        ))}
      </div>
    </div>
  );
}
