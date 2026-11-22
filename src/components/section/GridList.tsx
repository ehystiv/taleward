import { useVirtualizer } from '@tanstack/react-virtual';
import { Fragment, useLayoutEffect, useRef, useState, type ReactNode } from 'react';

/** Above this many items only the visible rows are rendered (CLAUDE.md). */
export const VIRTUALIZE_OVER = 200;
const CARD_MIN_WIDTH = 208;
const GAP = 16;
const ROW_ESTIMATE = 300;

interface GridListProps<T> {
  items: T[];
  getKey: (item: T) => string;
  renderItem: (item: T) => ReactNode;
}

/** Responsive card grid that virtualizes its rows when the list is long. */
export function GridList<T>(props: GridListProps<T>) {
  return props.items.length > VIRTUALIZE_OVER ? (
    <VirtualGrid {...props} />
  ) : (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-4">
      {props.items.map((item) => (
        <Fragment key={props.getKey(item)}>{props.renderItem(item)}</Fragment>
      ))}
    </div>
  );
}

function VirtualGrid<T>({ items, getKey, renderItem }: GridListProps<T>) {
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
  const rows = Math.ceil(items.length / columns);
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
            {items.slice(row.index * columns, (row.index + 1) * columns).map((item) => (
              <Fragment key={getKey(item)}>{renderItem(item)}</Fragment>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
