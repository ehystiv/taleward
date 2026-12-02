import type { BoxColor, SystemRarity } from '../../bindings';
import { useCampaignSystem } from '../npcs/api';
import { useLibrary } from '../settings/api';
import { useRarityLabels } from './useRarityLabels';

/** Mirrors the core's `default_rarities`, which it serves when a system declares none. */
const defaults: [string, BoxColor][] = [
  ['common', 'sage'],
  ['uncommon', 'green'],
  ['rare', 'blue'],
  ['very_rare', 'violet'],
  ['legendary', 'amber'],
  ['artifact', 'rose'],
];

/**
 * The rarities of the campaign's game system, in system order; undefined while loading.
 * Built-in systems show the translated default labels, user systems their labels verbatim.
 * A campaign without a readable system gets the defaults, as the core does when it checks.
 */
export function useRarities(): SystemRarity[] | undefined {
  const { data: system, isError } = useCampaignSystem();
  const library = useLibrary().data;
  const translated = useRarityLabels();
  const withTranslation = (list: SystemRarity[]) =>
    list.map((r) => ({ ...r, label: translated[r.key] ?? r.label }));
  if (isError) {
    return withTranslation(defaults.map(([key, color]) => ({ key, label: key, color })));
  }
  if (!system || !library) return undefined;
  const builtIn = library.systems.some((s) => s.id === system.id && s.origin === 'builtIn');
  return builtIn ? withTranslation(system.rarities) : system.rarities;
}
