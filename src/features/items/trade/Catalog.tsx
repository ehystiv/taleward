import { useLingui } from '@lingui/react/macro';
import { useVirtualizer } from '@tanstack/react-virtual';
import { ArrowLeftToLine, ArrowRightFromLine, Search } from 'lucide-react';
import { useRef, useState } from 'react';
import { VIRTUALIZE_OVER } from '../../../components/section/GridList';
import { iconButton } from '../../../components/styles';
import { Select } from '../../../components/Select';
import { useEntities } from '../../entities/api';
import type { EntitySummary } from '../../entities/types';
import { itemDataOf } from '../itemData';
import { formatValue } from '../itemValue';
import { useCurrency } from '../useCurrency';
import { useRarities } from '../useRarities';
import { catalogOf, type CatalogSort } from './catalogSort';
import { useTradeStore, type Side } from './tradeStore';

const ROW_ESTIMATE = 40;

function CatalogRow({ item, currency }: { item: EntitySummary; currency: string }) {
  const { t } = useLingui();
  const addItem = useTradeStore((s) => s.addItem);
  const add = (side: Side) => addItem(side, { ...item, value: itemDataOf(item.data).value });
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto_auto_auto] items-center gap-2 border-t border-border-faint py-1 text-sm">
      <span className="truncate" title={item.name}>
        {item.name}
      </span>
      <span className="font-num text-xs text-text-secondary">
        {formatValue(itemDataOf(item.data).value, currency)}
      </span>
      <button
        type="button"
        className={iconButton}
        aria-label={t`Add ${item.name} to the player offer`}
        title={t`Add ${item.name} to the player offer`}
        onClick={() => add('offered')}
      >
        <ArrowRightFromLine aria-hidden="true" size={15} />
      </button>
      <button
        type="button"
        className={iconButton}
        aria-label={t`Add ${item.name} to the received offer`}
        title={t`Add ${item.name} to the received offer`}
        onClick={() => add('received')}
      >
        <ArrowLeftToLine aria-hidden="true" size={15} />
      </button>
    </div>
  );
}

function VirtualRows({ items, currency }: { items: EntitySummary[]; currency: string }) {
  const scrollRef = useRef<HTMLDivElement>(null);
  // eslint-disable-next-line react-hooks/incompatible-library -- the result is only used in this component
  const virtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_ESTIMATE,
    overscan: 8,
  });
  return (
    <div ref={scrollRef} className="max-h-[60vh] overflow-y-auto">
      <ul className="relative w-full" style={{ height: virtualizer.getTotalSize() }}>
        {virtualizer.getVirtualItems().map((row) => (
          <li
            key={items[row.index]!.id}
            className="absolute left-0 top-0 w-full"
            style={{ transform: `translateY(${row.start}px)` }}
          >
            <CatalogRow item={items[row.index]!} currency={currency} />
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Every item with search and sorting; two buttons add it to either side of the trade. */
export function Catalog() {
  const { t } = useLingui();
  const currency = useCurrency();
  const items = useEntities('item').data ?? [];
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<CatalogSort>('name');
  const rarityKeys = useRarities()?.map((r) => r.key);
  const shown = catalogOf(items, search, sort, rarityKeys);
  return (
    <section
      aria-label={t`Catalog`}
      className="flex min-w-0 flex-col gap-2 rounded-md border border-border-subtle bg-surface p-3"
    >
      <h3 className="font-display text-xs uppercase tracking-[0.14em] text-text-muted">
        {t`Catalog`}
      </h3>
      <div className="flex gap-2">
        <label className="flex min-w-0 flex-1 items-center gap-2 rounded-sm border border-border-subtle bg-surface-inset px-2 focus-within:border-gold focus-within:ring-1 focus-within:ring-gold">
          <Search aria-hidden="true" size={14} className="text-text-muted" />
          <input
            type="search"
            aria-label={t`Search the catalog`}
            placeholder={t`Search`}
            className="w-full bg-transparent py-1 placeholder:text-text-muted focus:outline-none"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <Select
          aria-label={t`Sort by`}
          className="!w-auto !py-1"
          value={sort}
          onChange={(v) => setSort(v as CatalogSort)}
          options={[
            { value: 'name', label: t`Name` },
            { value: 'value', label: t`Value` },
            { value: 'rarity', label: t`Rarity` },
          ]}
        />
      </div>
      {shown.length === 0 ? (
        <p className="italic text-text-secondary">{t`No items match your search.`}</p>
      ) : shown.length > VIRTUALIZE_OVER ? (
        <VirtualRows items={shown} currency={currency} />
      ) : (
        <ul>
          {shown.map((item) => (
            <li key={item.id}>
              <CatalogRow item={item} currency={currency} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
