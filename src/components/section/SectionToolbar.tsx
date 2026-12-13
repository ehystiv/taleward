import { useLingui } from '@lingui/react/macro';
import { ArrowDownUp, Info, LayoutGrid, List, Plus, Search, Table } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { Ref } from 'react';
import { goldButton } from '../styles';

/** `list` is a section's own list, which replaces grid and table; `extra` is its extra view. */
export type SectionView = 'grid' | 'table' | 'list' | 'extra';

export interface ExtraView {
  /** Accessible name of its toolbar button, e.g. "Chains view". */
  label: string;
  Icon: LucideIcon;
}

interface SectionToolbarProps {
  title: string;
  /** Lower-case name of one entry, for the New button. */
  singular: string;
  onNew: () => void;
  Icon: LucideIcon;
  color: string;
  total: number;
  search: string;
  onSearch: (value: string) => void;
  /** Lets the "/" shortcut focus the search field. */
  searchRef?: Ref<HTMLInputElement>;
  view: SectionView;
  onView: (view: SectionView) => void;
  extraView?: ExtraView;
  /** The section has its own list view instead of the card grid and the table. */
  hasList?: boolean;
  reorderable: boolean;
  /** Cards from several folders are shown, so manual order is off. */
  reorderBlocked: boolean;
}

export function SectionToolbar({
  title,
  singular,
  onNew,
  Icon,
  color,
  total,
  search,
  onSearch,
  searchRef,
  view,
  onView,
  extraView,
  hasList = false,
  reorderable,
  reorderBlocked,
}: SectionToolbarProps) {
  const { t } = useLingui();
  const seg = (active: boolean) =>
    `grid size-8 place-items-center rounded-sm ${
      active ? 'bg-active-bg text-gold-light' : 'text-text-secondary hover:text-text'
    }`;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h2 id="section-title" className="flex items-center gap-3 text-xl">
          <Icon aria-hidden="true" size={20} style={{ color }} />
          {title}
        </h2>
        <span className="font-num text-sm text-text-muted">{t`${total} total`}</span>
        <label className="flex min-w-48 flex-1 items-center gap-2 rounded-sm border border-border-subtle bg-surface-inset px-3 focus-within:border-gold focus-within:ring-1 focus-within:ring-gold sm:max-w-sm">
          <Search aria-hidden="true" size={16} className="text-text-muted" />
          <input
            ref={searchRef}
            type="search"
            value={search}
            onChange={(e) => onSearch(e.target.value)}
            placeholder={t`Search ${title} (/)`}
            aria-label={t`Search ${title}`}
            className="w-full bg-transparent py-2 placeholder:text-text-muted focus:outline-none"
          />
        </label>
        <button
          type="button"
          aria-label={t`New ${singular}`}
          title={t`New ${singular} (N)`}
          onClick={onNew}
          className={goldButton}
        >
          <Plus aria-hidden="true" size={16} />
          {t`New ${singular}`}
        </button>
        <div
          role="group"
          aria-label={t`View`}
          className="flex rounded-sm border border-border-subtle p-0.5"
        >
          {hasList ? (
            <button
              type="button"
              aria-pressed={view === 'list'}
              aria-label={t`List view`}
              title={t`List view`}
              className={seg(view === 'list')}
              onClick={() => onView('list')}
            >
              <List aria-hidden="true" size={16} />
            </button>
          ) : (
            <>
              <button
                type="button"
                aria-pressed={view === 'grid'}
                aria-label={t`Grid view`}
                title={t`Grid view`}
                className={seg(view === 'grid')}
                onClick={() => onView('grid')}
              >
                <LayoutGrid aria-hidden="true" size={16} />
              </button>
              <button
                type="button"
                aria-pressed={view === 'table'}
                aria-label={t`Table view`}
                title={t`Table view`}
                className={seg(view === 'table')}
                onClick={() => onView('table')}
              >
                <Table aria-hidden="true" size={16} />
              </button>
            </>
          )}
          {extraView && (
            <button
              type="button"
              aria-pressed={view === 'extra'}
              aria-label={extraView.label}
              title={extraView.label}
              className={seg(view === 'extra')}
              onClick={() => onView('extra')}
            >
              <extraView.Icon aria-hidden="true" size={16} />
            </button>
          )}
        </div>
        {reorderBlocked && (
          <span className="inline-flex items-center gap-1 text-sm text-text-muted">
            <Info aria-hidden="true" size={14} />
            {t`Open a single folder to reorder by hand.`}
          </span>
        )}
        {reorderable && (
          <span
            className="inline-flex items-center gap-1 text-sm text-text-muted"
            title={t`Drag cards to reorder`}
          >
            <ArrowDownUp aria-hidden="true" size={14} />
            {t`Manual order`}
          </span>
        )}
      </div>
      {search.trim() !== '' && (
        <p className="flex items-center gap-1 text-sm text-text-muted">
          <Info aria-hidden="true" size={14} />
          {t`Search covers all folders.`}
        </p>
      )}
    </div>
  );
}
