import { useLingui } from '@lingui/react/macro';
import { useVirtualizer } from '@tanstack/react-virtual';
import { ChevronDown, ChevronRight, Folder as FolderIcon, type LucideIcon } from 'lucide-react';
import { useRef, useState } from 'react';
import { VIRTUALIZE_OVER } from '../../../components/section/GridList';
import { textInput } from '../../../components/styles';
import type { Folder } from '../../entities/types';
import { checkState, packRows, toggled, type PackItem, type PackRow } from './packTree';
import { TriCheckbox } from './TriCheckbox';

/** Entries above which a section gets a search box. */
const SEARCH_OVER = 20;
const ROW_HEIGHT = 32;

interface SectionTreeProps {
  label: string;
  icon: LucideIcon;
  /** CSS variable of the category color. */
  color: string;
  items: PackItem[];
  folders: Folder[];
  selected: ReadonlySet<string>;
  onChange: (next: Set<string>) => void;
}

interface RowsProps {
  rows: PackRow[];
  selected: ReadonlySet<string>;
  onChange: (next: Set<string>) => void;
}

function Row({ row, selected, onChange }: { row: PackRow } & Omit<RowsProps, 'rows'>) {
  const ids = row.kind === 'folder' ? row.ids : [row.id];
  return (
    <label
      className="flex h-8 items-center gap-2"
      style={{ paddingLeft: `${row.depth * 1.25 + 1.5}rem` }}
    >
      <TriCheckbox
        state={checkState(ids, selected)}
        label={row.name}
        onToggle={() => onChange(toggled(selected, ids))}
      />
      {row.kind === 'folder' && <FolderIcon aria-hidden="true" size={14} className="text-gold" />}
      <span className="truncate" title={row.name}>
        {row.name}
      </span>
    </label>
  );
}

function PlainRows({ rows, ...rest }: RowsProps) {
  return (
    <ul>
      {rows.map((row) => (
        <li key={`${row.kind}-${row.id}`}>
          <Row row={row} {...rest} />
        </li>
      ))}
    </ul>
  );
}

function VirtualRows({ rows, ...rest }: RowsProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  // eslint-disable-next-line react-hooks/incompatible-library -- the result is only used in this component
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 8,
  });
  return (
    <div ref={scrollRef} className="max-h-72 overflow-y-auto">
      <ul className="relative w-full" style={{ height: virtualizer.getTotalSize() }}>
        {virtualizer.getVirtualItems().map((v) => {
          const row = rows[v.index]!;
          return (
            <li
              key={`${row.kind}-${row.id}`}
              className="absolute left-0 top-0 w-full"
              style={{ transform: `translateY(${v.start}px)` }}
            >
              <Row row={row} {...rest} />
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** One section of the export tree: a tri-state header and, once opened, its folders and entries. */
export function SectionTree({
  label,
  icon: Icon,
  color,
  items,
  folders,
  selected,
  onChange,
}: SectionTreeProps) {
  const { t } = useLingui();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  // Rows are only worked out for a section that is open.
  const rows = open ? packRows(items, folders, query) : [];
  // While searching, the section acts on the entries it shows, like the folders do.
  const ids =
    open && query.trim() !== ''
      ? rows.flatMap((r) => (r.kind === 'item' ? [r.id] : []))
      : items.map((i) => i.id);
  const Rows = rows.length > VIRTUALIZE_OVER ? VirtualRows : PlainRows;
  const ticked = items.filter((i) => selected.has(i.id)).length;
  return (
    <section aria-label={label}>
      <div className="flex items-center gap-2 py-1">
        <button
          type="button"
          className="grid size-6 place-items-center text-text-secondary hover:text-gold-light"
          aria-expanded={open}
          aria-label={open ? t`Hide ${label}` : t`Show ${label}`}
          onClick={() => setOpen(!open)}
        >
          {open ? (
            <ChevronDown aria-hidden="true" size={16} />
          ) : (
            <ChevronRight aria-hidden="true" size={16} />
          )}
        </button>
        <label className="flex items-center gap-2">
          <TriCheckbox
            state={checkState(ids, selected)}
            label={label}
            disabled={items.length === 0}
            onToggle={() => onChange(toggled(selected, ids))}
          />
          <Icon aria-hidden="true" size={16} style={{ color }} />
          <span className="font-display tracking-[0.04em]">{label}</span>
        </label>
        <span className="font-num text-xs text-text-muted">{t`${ticked} of ${items.length}`}</span>
      </div>
      {open && (
        <div className="flex flex-col gap-1 pb-2">
          {items.length > SEARCH_OVER && (
            <input
              type="search"
              className={`${textInput} ml-6 w-auto`}
              aria-label={t`Search ${label}`}
              placeholder={t`Search`}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          )}
          <Rows rows={rows} selected={selected} onChange={onChange} />
        </div>
      )}
    </section>
  );
}
