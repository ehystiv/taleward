import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useLingui } from '@lingui/react/macro';
import { GripVertical } from 'lucide-react';
import type { ReactNode } from 'react';
import type { EntitySummary } from '../../features/entities/types';
import { EntityActionsBar } from './EntityActionsBar';
import { EntityImage } from './EntityImage';
import { FavoriteStar } from './FavoriteStar';
import type { EntityActions } from './types';

interface EntityCardProps {
  entity: EntitySummary;
  color: string;
  meta: ReactNode;
  extraAction?: ReactNode;
  actions: EntityActions;
  reorderable: boolean;
}

export function EntityCard({
  entity,
  color,
  meta,
  extraAction,
  actions,
  reorderable,
}: EntityCardProps) {
  const { t } = useLingui();
  const {
    setNodeRef,
    setActivatorNodeRef,
    attributes,
    listeners,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: entity.id, disabled: !reorderable });
  const style = {
    transform: CSS.Translate.toString(transform),
    transition: transition,
    borderLeftColor: color,
  };
  return (
    <article
      ref={setNodeRef}
      style={style}
      className={`flex flex-col gap-2 rounded-md border border-border-faint border-l-[3px] bg-surface p-3 ${
        isDragging ? 'z-10 opacity-70 shadow-xl' : ''
      }`}
    >
      <div className="relative">
        {/* Mouse shortcut only: the name button below is the keyboard way in. */}
        <div className="cursor-pointer" onClick={() => actions.open(entity)}>
          <EntityImage assetId={entity.imageAssetId} color={color} className="aspect-[4/3]" />
        </div>
        {reorderable && (
          <button
            type="button"
            ref={setActivatorNodeRef}
            {...attributes}
            {...listeners}
            aria-label={t`Reorder ${entity.name}`}
            className="absolute left-1.5 top-1.5 cursor-grab touch-none rounded-full bg-surface-deep/70 p-1.5 text-text-secondary hover:text-gold-light"
          >
            <GripVertical aria-hidden="true" size={16} />
          </button>
        )}
        <div className="absolute right-1.5 top-1.5">
          <FavoriteStar
            overlay
            name={entity.name}
            favorite={entity.favorite}
            onToggle={() => actions.toggleFavorite(entity)}
          />
        </div>
      </div>
      <button
        type="button"
        onClick={() => actions.open(entity)}
        className="line-clamp-2 break-words text-left font-display text-base text-text hover:text-gold-light"
        title={entity.name}
      >
        {entity.name}
      </button>
      <div className="min-h-5 text-sm text-text-secondary">{meta}</div>
      <EntityActionsBar entity={entity} actions={actions}>
        {extraAction}
      </EntityActionsBar>
    </article>
  );
}
