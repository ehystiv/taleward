import type { QuestCategory } from '../../bindings';
import { Chip } from '../../components/section/SheetParts';
import { categoryColor } from './questData';
import { useCategoryLabels } from './useQuestLabels';

export function CategoryChip({ category }: { category: QuestCategory }) {
  const labels = useCategoryLabels();
  return <Chip dot={categoryColor(category)}>{labels[category]}</Chip>;
}
