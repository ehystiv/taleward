import { useLingui } from '@lingui/react/macro';
import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { commands } from '../../bindings';
import { toast } from '../../components/toast-store';
import { autosaveScope } from '../entities/autosave';
import { invalidateCampaignData } from './api';
import { useErrorMessage } from './errors';

export const historyQuery = queryOptions({
  queryKey: ['history'],
  queryFn: () => commands.historyStatus(),
});

export type HistoryDirection = 'undo' | 'redo';

const RUNNING = ['history-step'];

/** Undo and redo of the last change, one at a time; the whole campaign is reloaded afterwards. */
export function useHistory() {
  const { t } = useLingui();
  const queryClient = useQueryClient();
  const message = useErrorMessage();
  const status = useQuery(historyQuery).data;
  const step = useMutation({
    // Same scope as the autosaves: text still being saved lands before the change is undone.
    ...autosaveScope,
    mutationKey: RUNNING,
    mutationFn: (direction: HistoryDirection) =>
      direction === 'undo' ? commands.undoChange() : commands.redoChange(),
    onSuccess: async (changed, direction) => {
      if (!changed) return;
      await invalidateCampaignData(queryClient);
      toast.info(direction === 'undo' ? t`Last change undone` : t`Change redone`);
    },
    onError: (error) => toast.error(message(error)),
  });
  const can = { undo: !!status?.canUndo, redo: !!status?.canRedo };
  return {
    canUndo: can.undo && !step.isPending,
    canRedo: can.redo && !step.isPending,
    /** Does nothing when there is nothing to do or a step is still running. */
    run: (direction: HistoryDirection) => {
      if (can[direction] && queryClient.isMutating({ mutationKey: RUNNING }) === 0) {
        step.mutate(direction);
      }
    },
  };
}
