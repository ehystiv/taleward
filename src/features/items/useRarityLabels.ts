import { useLingui } from '@lingui/react/macro';

/** Translated labels of the six default rarity keys; used for built-in systems only. */
export function useRarityLabels(): Record<string, string> {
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
