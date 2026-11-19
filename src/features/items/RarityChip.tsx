import type { Rarity } from '../../bindings';
import { Chip } from '../../components/section/SheetParts';
import { rarityColor } from './itemData';
import { useRarityLabels } from './useRarityLabels';

export function RarityChip({ rarity }: { rarity: Rarity }) {
  const labels = useRarityLabels();
  return <Chip dot={rarityColor(rarity)}>{labels[rarity]}</Chip>;
}
