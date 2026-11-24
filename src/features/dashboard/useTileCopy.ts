import { useLingui } from '@lingui/react/macro';
import type { EntityType } from '../../bindings';

export interface TileCopy {
  /** Accessible name of the "+" button. */
  create: string;
  /** Shown when the section is empty. */
  prompt: string;
  /** Label of the button that creates the first entry. */
  first: string;
}

/** Wording per section; each one has its own voice, so there is no shared template. */
export function useTileCopy(): Record<EntityType, TileCopy> {
  const { t } = useLingui();
  return {
    quest: {
      create: t`New quest`,
      prompt: t`No quests yet`,
      first: t`Start the first quest`,
    },
    journal: {
      create: t`New journal entry`,
      prompt: t`The journal is blank`,
      first: t`Write the first entry`,
    },
    npc: {
      create: t`New NPC`,
      prompt: t`No one has been met yet`,
      first: t`Introduce the first NPC`,
    },
    faction: {
      create: t`New faction`,
      prompt: t`No factions yet`,
      first: t`Found the first faction`,
    },
    place: {
      create: t`New place`,
      prompt: t`The map has no places yet`,
      first: t`Add the first place`,
    },
    item: {
      create: t`New item`,
      prompt: t`The vault is empty`,
      first: t`Add the first item`,
    },
    spell: {
      create: t`New weapon or spell`,
      prompt: t`No weapons or spells yet`,
      first: t`Add the first weapon or spell`,
    },
    note: {
      create: t`New note`,
      prompt: t`No notes yet`,
      first: t`Jot down the first note`,
    },
    rule: {
      create: t`New rule`,
      prompt: t`No house rules yet`,
      first: t`Write the first rule`,
    },
  };
}
