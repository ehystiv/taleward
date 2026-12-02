import { useLingui } from '@lingui/react/macro';
import { Backpack, Sparkles, Swords } from 'lucide-react';
import { useState } from 'react';
import type { EntityLink, ExtraBox, LinkKind } from '../../bindings';
import type { TypeForm } from '../../components/section/EntityForm';
import type { Entity } from '../entities/types';
import { useCampaignSystem, useLinkTargets } from './api';
import { ExtraBoxesEditor } from './ExtraBoxesEditor';
import { LinkedListEditor } from './LinkedListEditor';
import { linkedLists, npcDataOf } from './npcData';
import { NpcStatFields, type StatEdits } from './NpcStatFields';
import { defaultEdits, parseStatInput, type Stats } from './stats';

type PlainLink = Pick<EntityLink, 'toId' | 'kind'>;

interface Notes {
  attacks: string;
  spells: string;
  gear: string;
}

/** Everything the form edits besides the shared fields. */
interface NpcDraft {
  edits: StatEdits;
  removed: string[];
  boxes: ExtraBox[];
  links: PlainLink[];
  notes: Notes;
}

const sameDraft = (a: NpcDraft, b: NpcDraft) => JSON.stringify(a) === JSON.stringify(b);

function initialDraft(entity: Entity | null): NpcDraft {
  const data = npcDataOf(entity?.data ?? { type: 'npc' });
  const links = [...(entity?.links ?? [])]
    .sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0))
    .map(({ toId, kind }) => ({ toId, kind }));
  return {
    edits: {},
    removed: [],
    boxes: data.extra_boxes,
    links,
    notes: { attacks: data.notes_attacks, spells: data.notes_spells, gear: data.notes_gear },
  };
}

/** NPC form state for the shared EntityForm: system-driven stats, extra boxes and linked lists. */
export function useNpcForm(entity: Entity | null): TypeForm | null {
  const { t } = useLingui();
  const system = useCampaignSystem().data;
  const targets = useLinkTargets();
  const [initial] = useState(() => initialDraft(entity));
  const [draft, setDraft] = useState(initial);
  if (!system) return null;

  const stored = npcDataOf(entity?.data ?? { type: 'npc' });
  const patch = (changes: Partial<NpcDraft>) => setDraft((d) => ({ ...d, ...changes }));
  const known = new Set(system.fields.map((f) => f.key));
  const others = Object.keys(stored.stats).filter(
    (key) => !known.has(key) && !draft.removed.includes(key),
  );

  // Defaults apply only to a new NPC, and a user edit (even clearing) wins over them.
  const edits = entity ? draft.edits : { ...defaultEdits(system), ...draft.edits };
  const stats: Stats = { ...stored.stats };
  draft.removed.forEach((key) => delete stats[key]);
  let valid = true;
  for (const field of system.fields) {
    const edit = edits[field.key];
    // The core computes formula fields on save; they are never edited.
    if (field.formula || edit === undefined) continue;
    if (typeof edit === 'boolean') {
      stats[field.key] = edit;
      continue;
    }
    const parsed = parseStatInput(field.type, edit, field);
    if (!parsed.ok) valid = false;
    else if (parsed.value === null) delete stats[field.key];
    else stats[field.key] = parsed.value;
  }

  const links: EntityLink[] = draft.links.map((link, sort) => ({ ...link, sort }));
  const lists = linkedLists(links, targets);
  const linkedIds = new Set(draft.links.map((l) => l.toId));
  const weaponsAndSpells = targets.filter((e) => e.type === 'spell' && !linkedIds.has(e.id));
  const isWeapon = (e: (typeof targets)[number]) =>
    e.data.type === 'spell' && e.data.spell_kind === 'weapon';
  const items = targets.filter((e) => e.type === 'item' && !linkedIds.has(e.id));

  const link = (toId: string, kind: LinkKind) => patch({ links: [...draft.links, { toId, kind }] });
  const unlink = (toId: string) => patch({ links: draft.links.filter((l) => l.toId !== toId) });
  const setNotes = (key: keyof Notes) => (text: string) =>
    patch({ notes: { ...draft.notes, [key]: text } });

  return {
    valid,
    dirty: !sameDraft(draft, initial),
    value: {
      data: {
        type: 'npc',
        stats,
        extra_boxes: draft.boxes,
        notes_attacks: draft.notes.attacks,
        notes_spells: draft.notes.spells,
        notes_gear: draft.notes.gear,
      },
      links,
    },
    fields: (
      <NpcStatFields
        system={system}
        stats={stored.stats}
        current={stats}
        edits={edits}
        onEdit={(key, value) => patch({ edits: { ...draft.edits, [key]: value } })}
        others={others}
        onRemoveOther={(key) => patch({ removed: [...draft.removed, key] })}
        prefilled={!entity && system.fields.some((f) => f.default != null)}
      />
    ),
    extras: (
      <>
        <ExtraBoxesEditor boxes={draft.boxes} onChange={(boxes) => patch({ boxes })} />
        <LinkedListEditor
          title={t`Attacks`}
          Icon={Swords}
          color="var(--sec-attacks)"
          linked={lists.attacks}
          candidates={weaponsAndSpells.filter(isWeapon)}
          linkLabel={t`Link a weapon`}
          freeTextLabel={t`Write an attack as free text`}
          placeholder={t`e.g. Dagger +4, 1d4+2`}
          notes={draft.notes.attacks}
          onNotes={setNotes('attacks')}
          onLink={(id) => link(id, 'has_spell')}
          onUnlink={unlink}
        />
        <LinkedListEditor
          title={t`Spells`}
          Icon={Sparkles}
          color="var(--sec-spells)"
          linked={lists.spells}
          candidates={weaponsAndSpells.filter((e) => !isWeapon(e))}
          linkLabel={t`Link a spell`}
          freeTextLabel={t`Write a spell as free text`}
          placeholder={t`e.g. Light, at will`}
          notes={draft.notes.spells}
          onNotes={setNotes('spells')}
          onLink={(id) => link(id, 'has_spell')}
          onUnlink={unlink}
        />
        <LinkedListEditor
          title={t`Gear`}
          Icon={Backpack}
          color="var(--sec-gear)"
          linked={lists.gear}
          candidates={items}
          linkLabel={t`Link an item`}
          freeTextLabel={t`Write a gear entry as free text`}
          placeholder={t`e.g. Rope, 50 ft`}
          notes={draft.notes.gear}
          onNotes={setNotes('gear')}
          onLink={(id) => link(id, 'has_item')}
          onUnlink={unlink}
        />
      </>
    ),
  };
}
