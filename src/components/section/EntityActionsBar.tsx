import { useLingui } from '@lingui/react/macro';
import { Copy, FolderInput, Pencil, Trash2 } from 'lucide-react';
import type { ReactNode } from 'react';
import type { EntitySummary } from '../../features/entities/types';
import type { EntityActions } from './types';

/** Small-caps Edit / Move / Duplicate / Delete row of a card. */
export function EntityActionsBar({
  entity,
  actions,
  children,
}: {
  entity: EntitySummary;
  actions: EntityActions;
  /** Extra actions, shown before Delete. */
  children?: ReactNode;
}) {
  const { t } = useLingui();
  const base =
    'inline-flex items-center gap-1 text-text-muted hover:text-text focus-visible:text-text';
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-1 font-display text-xs tracking-[0.06em] [font-variant:small-caps]">
      <button
        type="button"
        className={base}
        aria-label={t`Edit ${entity.name}`}
        onClick={() => actions.edit(entity)}
      >
        <Pencil aria-hidden="true" size={13} />
        {t`Edit`}
      </button>
      <button
        type="button"
        className={`${base} hover:text-act-move`}
        aria-label={t`Move ${entity.name}`}
        onClick={() => actions.move(entity)}
      >
        <FolderInput aria-hidden="true" size={13} />
        {t`Move`}
      </button>
      <button
        type="button"
        className={`${base} hover:text-act-duplicate`}
        aria-label={t`Duplicate ${entity.name}`}
        onClick={() => actions.duplicate(entity)}
      >
        <Copy aria-hidden="true" size={13} />
        {t`Duplicate`}
      </button>
      {children}
      <button
        type="button"
        className={`${base} hover:text-danger`}
        aria-label={t`Delete ${entity.name}`}
        onClick={() => actions.remove(entity)}
      >
        <Trash2 aria-hidden="true" size={13} />
        {t`Delete`}
      </button>
    </div>
  );
}
