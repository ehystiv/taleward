import { useLingui } from '@lingui/react/macro';
import { Search } from 'lucide-react';
import { useState } from 'react';
import { sectionOfType } from '../../app/sections';
import { Modal } from '../../components/Modal';
import { EntityImage } from '../../components/section/EntityImage';
import { GridList } from '../../components/section/GridList';
import { textInput } from '../../components/styles';
import { useEntities } from '../entities/api';
import type { EntitySummary } from '../entities/types';
import { useAssignItem } from './api';

const color = sectionOfType('npc')?.color ?? 'var(--cat-npc)';

interface NpcPickerProps {
  item: Pick<EntitySummary, 'id' | 'name'>;
  /** NPCs already carrying the item: shown dimmed and not selectable. */
  holders: EntitySummary[];
  onClose: () => void;
}

/** Search the NPCs and give the item to one of them. */
export function NpcPicker({ item, holders, onClose }: NpcPickerProps) {
  const { t } = useLingui();
  const npcs = useEntities('npc').data ?? [];
  const assign = useAssignItem();
  const [search, setSearch] = useState('');
  const carrying = new Set(holders.map((h) => h.id));
  const needle = search.trim().toLowerCase();
  const shown = npcs.filter((n) => n.name.toLowerCase().includes(needle));

  const pick = (npc: EntitySummary) => (
    <button
      type="button"
      disabled={carrying.has(npc.id)}
      onClick={() =>
        void assign.mutateAsync({ itemId: item.id, npcId: npc.id }).then(onClose, () => {})
      }
      title={npc.name}
      className="flex flex-col gap-2 rounded-md border border-border-faint bg-surface p-2 text-left font-display enabled:hover:border-gold/60 disabled:opacity-50"
    >
      <EntityImage assetId={npc.imageAssetId} color={color} className="aspect-[4/3]" />
      <span className="truncate">{npc.name}</span>
      {carrying.has(npc.id) && (
        <span className="text-sm text-text-muted">{t`Already carries it`}</span>
      )}
    </button>
  );

  return (
    <Modal size="md" title={t`Assign ${item.name}`} onClose={onClose}>
      <div className="flex flex-col gap-4">
        <label className="flex items-center gap-2 rounded-sm border border-border-subtle bg-surface-inset px-3 focus-within:border-gold focus-within:ring-1 focus-within:ring-gold">
          <Search aria-hidden="true" size={16} className="text-text-muted" />
          <input
            type="search"
            aria-label={t`Search NPCs`}
            placeholder={t`Search NPCs`}
            className={`${textInput} border-0 bg-transparent px-0`}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        {shown.length === 0 ? (
          <p className="italic text-text-secondary">{t`No NPCs match your search.`}</p>
        ) : (
          <div role="group" aria-label={t`NPCs`}>
            <GridList items={shown} getKey={(n) => n.id} renderItem={pick} />
          </div>
        )}
      </div>
    </Modal>
  );
}
