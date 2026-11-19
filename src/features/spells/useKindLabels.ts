import { useLingui } from '@lingui/react/macro';
import type { SpellKind } from '../../bindings';

export function useKindLabels(): Record<SpellKind, string> {
  const { t } = useLingui();
  return { weapon: t`Weapon`, spell: t`Spell`, ability: t`Ability` };
}
