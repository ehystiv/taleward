import { plural } from '@lingui/core/macro';
import { useLingui } from '@lingui/react/macro';
import { Check, Search } from 'lucide-react';
import { useState } from 'react';
import { EntityImage } from '../../components/section/EntityImage';
import { GridList } from '../../components/section/GridList';
import { Modal } from '../../components/Modal';
import { ghostButton, goldButton, textInput } from '../../components/styles';
import { sectionOfType } from '../../app/sections';
import { useEntities } from '../entities/api';
import type { EntitySummary } from '../entities/types';
import { useAddFactionMembers } from './api';

const color = sectionOfType('npc')?.color ?? 'var(--cat-npc)';

interface MemberPickerProps {
  factionId: string;
  /** NPCs already in the faction: shown dimmed and not selectable. */
  memberIds: Set<string>;
  onClose: () => void;
}

/** Multi-select of existing NPCs to add to a faction. */
export function MemberPicker({ factionId, memberIds, onClose }: MemberPickerProps) {
  const { t } = useLingui();
  const npcs = useEntities('npc').data ?? [];
  const add = useAddFactionMembers(factionId);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const needle = search.trim().toLowerCase();
  const shown = npcs.filter((n) => n.name.toLowerCase().includes(needle));
  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  async function confirm() {
    await add.mutateAsync([...selected]).then(onClose, () => {});
  }

  function pick(npc: EntitySummary) {
    const already = memberIds.has(npc.id);
    const checked = selected.has(npc.id);
    return (
      <button
        type="button"
        role="checkbox"
        aria-checked={checked}
        aria-disabled={already}
        onClick={() => !already && toggle(npc.id)}
        className={`relative flex flex-col gap-2 rounded-md border bg-surface p-2 text-left font-display ${
          checked ? 'border-gold' : 'border-border-faint'
        } ${already ? 'opacity-50' : 'hover:border-gold/60'}`}
      >
        <EntityImage assetId={npc.imageAssetId} color={color} className="aspect-[4/3]" />
        <span
          aria-hidden="true"
          className={`absolute right-3 top-3 grid size-5 place-items-center rounded-sm border ${
            checked
              ? 'border-gold bg-gold-solid text-surface-deep'
              : 'border-border-subtle bg-surface-deep/70'
          }`}
        >
          {checked && <Check size={14} />}
        </span>
        <span className="truncate" title={npc.name}>
          {npc.name}
        </span>
        {already && <span className="text-xs text-text-muted">{t`already a member`}</span>}
      </button>
    );
  }

  return (
    <Modal
      size="md"
      title={t`Add members`}
      onClose={onClose}
      footer={
        <>
          <button type="button" className={`${ghostButton} ml-auto`} onClick={onClose}>
            {t`Cancel`}
          </button>
          <button
            type="button"
            className={goldButton}
            disabled={selected.size === 0}
            onClick={() => void confirm()}
          >
            {plural(selected.size, { one: 'Add # member', other: 'Add # members' })}
          </button>
        </>
      }
    >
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
