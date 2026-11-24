import { useLingui } from '@lingui/react/macro';
import { ChevronLeft, ChevronRight, Copy, FolderInput, Pencil, Trash2 } from 'lucide-react';
import { useEffect, type KeyboardEvent } from 'react';
import type { EntitySummary } from '../../features/entities/types';
import { isNotFound } from '../../features/campaign/errors';
import { useEntity } from '../../features/entities/api';
import { ShowToPlayersButton } from '../../features/player/gm/ShowToPlayersButton';
import { Modal } from '../Modal';
import { ghostButton, goldButton } from '../styles';
import { FavoriteStar } from './FavoriteStar';
import { ReferencedBy } from './ReferencedBy';
import type { EntityActions, RenderSheet } from './types';

interface EntityModalProps {
  /** The list being browsed, in display order; prev/next walk it. */
  entities: EntitySummary[];
  id: string;
  singular: string;
  actions: EntityActions;
  renderSheet: RenderSheet;
  folderPath: (entity: EntitySummary) => string | null;
  onNavigate: (id: string) => void;
  onClose: () => void;
}

const typing = (target: EventTarget) =>
  target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName);

export function EntityModal({
  entities,
  id,
  singular,
  actions,
  renderSheet,
  folderPath,
  onNavigate,
  onClose,
}: EntityModalProps) {
  const { t } = useLingui();
  const index = entities.findIndex((e) => e.id === id);
  const summary = entities[index];
  const { data: entity, error } = useEntity(id);
  // The entry can vanish while the sheet is open, e.g. by undoing its creation.
  const gone = isNotFound(error) || !!entity?.deletedAt;
  useEffect(() => {
    if (gone) onClose();
  }, [gone, onClose]);
  if (!summary) return null;

  const prev = entities[index - 1];
  const next = entities[index + 1];

  function onKeyDown(event: KeyboardEvent) {
    if (typing(event.target)) return;
    if (event.key === 'ArrowLeft' && prev) onNavigate(prev.id);
    if (event.key === 'ArrowRight' && next) onNavigate(next.id);
  }

  const arrow =
    'fixed top-1/2 z-10 grid size-11 -translate-y-1/2 place-items-center rounded-full border border-gold/40 bg-surface-modal text-gold hover:text-gold-light disabled:opacity-30';
  return (
    <Modal
      size="xl"
      title={summary.name}
      subtitle={folderPath(summary)}
      onClose={onClose}
      onKeyDown={onKeyDown}
      headerExtra={
        <>
          <span className="mt-1 font-num text-sm text-text-muted">
            {t`${index + 1} of ${entities.length}`}
          </span>
          <FavoriteStar
            name={summary.name}
            favorite={summary.favorite}
            onToggle={() => actions.toggleFavorite(summary)}
          />
        </>
      }
      edge={
        <>
          <button
            type="button"
            className={`${arrow} left-4`}
            aria-label={t`Previous ${singular}`}
            disabled={!prev}
            onClick={() => prev && onNavigate(prev.id)}
          >
            <ChevronLeft aria-hidden="true" />
          </button>
          <button
            type="button"
            className={`${arrow} right-4`}
            aria-label={t`Next ${singular}`}
            disabled={!next}
            onClick={() => next && onNavigate(next.id)}
          >
            <ChevronRight aria-hidden="true" />
          </button>
        </>
      }
      footer={
        <>
          <button type="button" className={goldButton} onClick={() => actions.edit(summary)}>
            <Pencil aria-hidden="true" size={16} />
            {t`Edit`}
          </button>
          <button type="button" className={ghostButton} onClick={() => actions.duplicate(summary)}>
            <Copy aria-hidden="true" size={16} />
            {t`Duplicate`}
          </button>
          <button type="button" className={ghostButton} onClick={() => actions.move(summary)}>
            <FolderInput aria-hidden="true" size={16} />
            {t`Move`}
          </button>
          {summary.imageAssetId && (
            <ShowToPlayersButton assetId={summary.imageAssetId} title={summary.name} />
          )}
          <button
            type="button"
            className={`${ghostButton} ml-auto hover:!text-danger`}
            onClick={() => actions.remove(summary)}
          >
            <Trash2 aria-hidden="true" size={16} />
            {t`Delete`}
          </button>
        </>
      }
    >
      {entity && renderSheet(entity)}
      <ReferencedBy id={id} />
    </Modal>
  );
}
