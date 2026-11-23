import { useLingui } from '@lingui/react/macro';
import type { EntityType } from '../bindings';

/** Singular, human type names for chips, quick view and the @ popup. */
export function useTypeLabels(): Partial<Record<EntityType, string>> {
  const { t } = useLingui();
  return {
    npc: t`NPC`,
    place: t`Place`,
    item: t`Item`,
    spell: t`Weapon or spell`,
    note: t`Note`,
    rule: t`Rule`,
    faction: t`Faction`,
    quest: t`Quest`,
    journal: t`Journal entry`,
  };
}
