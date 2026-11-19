import { useLingui } from '@lingui/react/macro';
import type { Rarity } from '../../bindings';

export function useRarityLabels(): Record<Rarity, string> {
  const { t } = useLingui();
  return {
    common: t`Common`,
    uncommon: t`Uncommon`,
    rare: t`Rare`,
    very_rare: t`Very rare`,
    legendary: t`Legendary`,
    artifact: t`Artifact`,
  };
}
