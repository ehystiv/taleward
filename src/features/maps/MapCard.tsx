import { useLingui } from '@lingui/react/macro';
import { FolderInput, Pencil, Swords, Trash2 } from 'lucide-react';
import { EntityImage } from '../../components/section/EntityImage';
import type { MapSummary } from './types';

const COLOR = 'var(--gold)';

export interface MapActions {
  open: (map: MapSummary) => void;
  edit: (map: MapSummary) => void;
  move: (map: MapSummary) => void;
  remove: (map: MapSummary) => void;
}

/** A map in the grid: image, name, size in pixels, and the shared card actions. */
export function MapCard({ map, actions }: { map: MapSummary; actions: MapActions }) {
  const { t } = useLingui();
  const base =
    'inline-flex items-center gap-1 text-text-muted hover:text-text focus-visible:text-text';
  return (
    <article
      style={{ borderLeftColor: COLOR }}
      className="flex flex-col gap-2 rounded-md border border-border-faint border-l-[3px] bg-surface p-3"
    >
      <div className="relative">
        <EntityImage assetId={map.imageAssetId} color={COLOR} className="aspect-[4/3]" />
        {map.isCombat && (
          <span className="absolute left-1.5 top-1.5 inline-flex items-center gap-1 rounded-full bg-surface-deep/80 px-2 py-0.5 text-xs">
            <Swords aria-hidden="true" size={12} />
            {t`Combat`}
          </span>
        )}
      </div>
      <button
        type="button"
        onClick={() => actions.open(map)}
        className="truncate text-left font-display text-base text-text hover:text-gold-light"
        title={map.name}
      >
        {map.name}
      </button>
      <div className="font-num text-sm text-text-secondary">{`${map.width} × ${map.height} px`}</div>
      <div className="flex flex-wrap gap-x-3 gap-y-1 font-display text-xs tracking-[0.06em] [font-variant:small-caps]">
        <button
          type="button"
          className={base}
          aria-label={t`Edit ${map.name}`}
          onClick={() => actions.edit(map)}
        >
          <Pencil aria-hidden="true" size={13} />
          {t`Edit`}
        </button>
        <button
          type="button"
          className={`${base} hover:text-act-move`}
          aria-label={t`Move ${map.name}`}
          onClick={() => actions.move(map)}
        >
          <FolderInput aria-hidden="true" size={13} />
          {t`Move`}
        </button>
        <button
          type="button"
          className={`${base} hover:text-danger`}
          aria-label={t`Delete ${map.name}`}
          onClick={() => actions.remove(map)}
        >
          <Trash2 aria-hidden="true" size={13} />
          {t`Delete`}
        </button>
      </div>
    </article>
  );
}
