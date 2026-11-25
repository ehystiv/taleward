import { useLingui } from '@lingui/react/macro';
import { queryOptions, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { commands } from '../../bindings';
import { toast } from '../../components/toast-store';
import { useState } from 'react';
import { campaignQuery, isCampaignScoped, useRestoreBackup } from '../campaign/api';
import { useErrorMessage } from '../campaign/errors';
import { useCoreMutation } from '../entities/api';
import { dropRetainedSaves, saveAllPending } from '../entities/autosave';
import { setRestoring } from './restoreStore';

/** Backups kept by the core; shown as "n of 10". */
export const MAX_BACKUPS = 10;

const backupsKey = ['backups'];

/** The backups of the open campaign (`dir` null) or of a campaign folder that is not open. */
export const useBackups = (dir: string | null) =>
  useQuery(
    queryOptions({
      queryKey: [...backupsKey, dir],
      queryFn: () => commands.listBackups(dir),
    }),
  );

/** Why the automatic backup made when the campaign was opened failed, if it did. */
export const useBackupWarning = () =>
  useQuery({ queryKey: ['backup-warning'], queryFn: () => commands.backupWarning() });

export const useCreateBackup = () => useCoreMutation(() => commands.createBackup(), [backupsKey]);

/**
 * Restores a backup behind the root RestoringDialog. Pending autosaves are finished first, so
 * nothing from the old state is written into the restored one; if some cannot be saved,
 * `unsaved` holds the backup until the GM chooses. Afterwards every cached campaign query is
 * reset, the active ones included.
 */
export function useRestore(dir: string | null) {
  const { t } = useLingui();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const message = useErrorMessage();
  const restore = useRestoreBackup();
  const [unsaved, setUnsaved] = useState<string | null>(null);

  /** Where to go next, or undefined to stay; navigation waits until the window is unblocked. */
  async function run(file: string, force: boolean) {
    if (!force && !(await saveAllPending(queryClient))) {
      setUnsaved(file);
      return;
    }
    try {
      await restore.mutateAsync({ dir, file });
    } catch (error) {
      toast.error(message(error));
      // A restore that failed badly closes the campaign; go to the Start screen if so.
      const open = await queryClient.fetchQuery({ ...campaignQuery, staleTime: 0 });
      if (open) return;
      queryClient.removeQueries({ predicate: isCampaignScoped });
      return '/' as const;
    }
    // Failed saves belong to the replaced state.
    dropRetainedSaves();
    await queryClient.resetQueries({ predicate: isCampaignScoped });
    toast.info(t`Backup restored.`);
    return '/campaign' as const;
  }

  async function start(file: string, force: boolean) {
    setRestoring(true);
    let next;
    try {
      next = await run(file, force);
    } finally {
      setRestoring(false);
    }
    if (next) await navigate({ to: next });
  }

  return {
    restore: (file: string) => start(file, false),
    unsaved,
    restoreAnyway: async () => {
      const file = unsaved!;
      setUnsaved(null);
      // The failed texts are given up here: the restore replaces what they belong to.
      dropRetainedSaves();
      await start(file, true);
    },
    keepEditing: () => setUnsaved(null),
  };
}
