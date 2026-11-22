import { useLingui } from '@lingui/react/macro';
import { forwardRef, useEffect, useImperativeHandle, useState, type CSSProperties } from 'react';
import type { EntityType } from '../bindings';
import { sectionOfType } from '../app/sections';
import { linkColorVar } from '../features/entities/linkColor';
import { MentionThumb } from './MentionThumb';
import { MENTION_TYPES, useMentionTargets } from './mentionTargets';
import { useTypeLabels } from './typeLabels';

const MAX_ROWS = 8;

export interface MentionPopupProps {
  query: string;
  /** The entity being edited; it cannot link to itself. */
  excludeId?: string;
  onPick: (id: string) => void;
  onClose: () => void;
}

export interface MentionPopupHandle {
  /** Returns true when the key was used by the popup. */
  onKeyDown: (event: KeyboardEvent) => boolean;
}

function Highlighted({ name, query }: { name: string; query: string }) {
  const at = name.toLowerCase().indexOf(query.toLowerCase());
  if (query === '' || at < 0) return name;
  return (
    <>
      {name.slice(0, at)}
      <b className="text-gold-light">{name.slice(at, at + query.length)}</b>
      {name.slice(at + query.length)}
    </>
  );
}

/** The @ autocomplete: type pills, a filtered listbox and keyboard help. */
export const MentionPopup = forwardRef<MentionPopupHandle, MentionPopupProps>(function MentionPopup(
  { query, excludeId, onPick, onClose },
  ref,
) {
  const { t, i18n } = useLingui();
  const typeLabels = useTypeLabels();
  const targets = useMentionTargets();
  const [type, setType] = useState<EntityType | null>(null);
  const [active, setActive] = useState(0);
  const [seenQuery, setSeenQuery] = useState(query);
  if (seenQuery !== query) {
    setSeenQuery(query);
    setActive(0);
  }

  const needle = query.toLowerCase();
  const rows = targets
    .filter(
      (e) =>
        e.id !== excludeId &&
        (type === null || e.type === type) &&
        e.name.toLowerCase().includes(needle),
    )
    .sort(
      (a, b) =>
        Number(b.name.toLowerCase().startsWith(needle)) -
          Number(a.name.toLowerCase().startsWith(needle)) || a.name.localeCompare(b.name),
    )
    .slice(0, MAX_ROWS);
  const selected = Math.min(active, rows.length - 1);

  const pickType = (next: EntityType | null) => {
    setType(next);
    setActive(0);
  };
  const filters = [null, ...MENTION_TYPES];

  useImperativeHandle(ref, () => ({
    onKeyDown(event) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        const step = event.key === 'ArrowDown' ? 1 : -1;
        setActive((rows.length + selected + step) % Math.max(rows.length, 1));
      } else if (event.key === 'Enter') {
        const row = rows[selected];
        if (row) onPick(row.id);
      } else if (event.key === 'Tab') {
        pickType(filters[(filters.indexOf(type) + 1) % filters.length] ?? null);
      } else return false;
      return true;
    },
  }));

  // Radix dialogs close on Esc before the editor sees it, so close the popup first.
  useEffect(() => {
    const closeFirst = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      onClose();
    };
    window.addEventListener('keydown', closeFirst, true);
    return () => window.removeEventListener('keydown', closeFirst, true);
  }, [onClose]);

  return (
    <div
      // Keep the editor focused while clicking inside the popup.
      onMouseDown={(e) => e.preventDefault()}
      className="z-50 flex w-80 flex-col gap-2 rounded-md border border-gold/40 bg-surface-modal p-2 shadow-2xl"
    >
      <div role="group" aria-label={t`Filter by type`} className="flex flex-wrap gap-1">
        {filters.map((f) => (
          <button
            key={f ?? 'all'}
            type="button"
            aria-pressed={type === f}
            onClick={() => pickType(f)}
            className="rounded-full border border-border-subtle px-2 py-0.5 font-display text-xs text-text-secondary aria-pressed:border-gold aria-pressed:text-gold-light"
          >
            {f === null ? t`All` : i18n._(sectionOfType(f)!.label)}
          </button>
        ))}
      </div>
      <ul role="listbox" aria-label={t`Link an entity`} className="flex flex-col">
        {rows.map((entity, i) => (
          <li
            key={entity.id}
            role="option"
            aria-selected={i === selected}
            onClick={() => onPick(entity.id)}
            style={{ '--lc': linkColorVar(entity.type) } as CSSProperties}
            className="flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1 aria-selected:bg-active-bg"
          >
            <MentionThumb assetId={entity.imageAssetId} />
            <span className="min-w-0 flex-1 truncate text-[var(--lc)]">
              <Highlighted name={entity.name} query={query} />
            </span>
            <span className="font-display text-xs text-text-muted">{typeLabels[entity.type]}</span>
          </li>
        ))}
        {rows.length === 0 && <li className="px-2 py-1 text-text-muted">{t`No matches`}</li>}
      </ul>
      <div className="text-xs text-text-muted">{t`↑↓ move · Enter insert · Tab type · Esc close`}</div>
    </div>
  );
});
