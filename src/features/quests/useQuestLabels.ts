import { useLingui } from '@lingui/react/macro';
import type { QuestCategory, QuestStatus } from '../../bindings';

export function useCategoryLabels(): Record<QuestCategory, string> {
  const { t } = useLingui();
  return { main: t`Main`, side: t`Side`, companion: t`Companion` };
}

export function useStatusLabels(): Record<QuestStatus, string> {
  const { t } = useLingui();
  return { active: t`Active`, completed: t`Completed`, failed: t`Failed` };
}
