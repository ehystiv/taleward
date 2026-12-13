import { useLingui } from '@lingui/react/macro';
import { Search, UserPlus } from 'lucide-react';
import { useState } from 'react';
import type { EntityInput } from '../../bindings';
import { Modal } from '../../components/Modal';
import { EntityForm } from '../../components/section/EntityForm';
import { EntityImage } from '../../components/section/EntityImage';
import { GridList } from '../../components/section/GridList';
import { ghostButton, hint, textInput } from '../../components/styles';
import { useCreateEntity, useEntities } from '../entities/api';
import type { EntitySummary } from '../entities/types';
import { emptyNpcData } from '../npcs/npcData';
import { useNpcForm } from '../npcs/useNpcForm';
import { Segmented } from './controls';

type Filter = 'all' | 'npc' | 'item';

interface AddUnitDialogProps {
  /** Puts a token of the entity on the map; the dialog stays open for more. */
  onPlace: (entity: { id: string; name: string }) => void;
  /** Name of the unit placed last, confirmed in the footer. */
  lastAdded: string | null;
  onClose: () => void;
}

const tile =
  'flex flex-col gap-1 rounded-sm border border-border-subtle bg-surface p-2 text-left hover:border-gold';

/** Picker of the NPCs and items to put on the map as tokens. */
export function AddUnitDialog({ onPlace, lastAdded, onClose }: AddUnitDialogProps) {
  const { t } = useLingui();
  const npcs = useEntities('npc').data ?? [];
  const items = useEntities('item').data ?? [];
  const create = useCreateEntity();
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);

  const needle = query.trim().toLowerCase();
  const shown = [...(filter === 'item' ? [] : npcs), ...(filter === 'npc' ? [] : items)].filter(
    (e) => e.name.toLowerCase().includes(needle),
  );
  const typeLabel = (e: EntitySummary) => (e.type === 'npc' ? t`NPC` : t`Item`);

  const saveNpc = async (input: EntityInput) => onPlace(await create.mutateAsync(input));

  return (
    <>
      <Modal
        title={t`Add unit`}
        onClose={onClose}
        footer={
          <>
            <span role="status" className={`${hint} flex-1`}>
              {lastAdded ? t`Added ${lastAdded}` : t`Click to place at the centre of the view`}
            </span>
            <button type="button" className={ghostButton} onClick={onClose}>
              {t`Close`}
            </button>
          </>
        }
      >
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <div className="w-64">
            <Segmented
              label={t`Type`}
              value={filter}
              options={[
                { value: 'all', label: t`All` },
                { value: 'npc', label: t`NPCs` },
                { value: 'item', label: t`Items` },
              ]}
              onChange={setFilter}
            />
          </div>
          <label className="relative min-w-40 flex-1">
            <Search
              aria-hidden="true"
              size={16}
              className="absolute top-1/2 left-3 -translate-y-1/2 text-text-muted"
            />
            <input
              type="search"
              aria-label={t`Search units`}
              placeholder={t`Search`}
              className={`${textInput} pl-9`}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <button
            type="button"
            className={`${ghostButton} ml-auto`}
            onClick={() => setCreating(true)}
          >
            <UserPlus aria-hidden="true" size={16} />
            {t`Create NPC`}
          </button>
        </div>
        {shown.length === 0 ? (
          <p className={hint}>{t`No units found.`}</p>
        ) : (
          <GridList
            items={shown}
            getKey={(e) => e.id}
            renderItem={(e) => (
              <button type="button" className={tile} title={e.name} onClick={() => onPlace(e)}>
                <EntityImage
                  assetId={e.imageAssetId}
                  color={e.type === 'npc' ? 'var(--cat-npc)' : 'var(--cat-item)'}
                  className="aspect-square w-full"
                />
                <span className="font-display text-xs text-text-muted">{typeLabel(e)}</span>
                <span className="truncate">{e.name}</span>
              </button>
            )}
          />
        )}
      </Modal>
      {creating && (
        <EntityForm
          type="npc"
          singular={t`NPC`}
          color="var(--cat-npc)"
          entityId={null}
          folderId={null}
          data={{ type: 'npc', ...emptyNpcData }}
          useTypeForm={useNpcForm}
          onSave={saveNpc}
          onClose={() => setCreating(false)}
        />
      )}
    </>
  );
}
