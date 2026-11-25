import { useLingui } from '@lingui/react/macro';
import { queryOptions, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { commands } from '../../bindings';
import { toast } from '../../components/toast-store';
import { useState } from 'react';
import { campaignQuery, isCampaignScoped, useRestoreBackup } from '../campaign/api';
import { useErrorMessage } from '../campaign/errors';
import { useCoreMutation } from '../entities/api';
import { watchAutosaves } from '../entities/autosave';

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
 * Restores a backup. `busy` stays true until it settles, so the screen can block meanwhile.
 * Pending autosaves are finished first, so nothing from the old state is written into the
 * restored one; afterwards every cached campaign query is reset, the active ones included.
 */
export function useRestore(dir: string | null) {
  const { t } = useLingui();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const message = useErrorMessage();
  const restore = useRestoreBackup();
  const [busy, setBusy] = useState(false);

  async function run(file: string) {
    const settled = watchAutosaves(queryClient);
    if (!(await settled())) {
      toast.error(t`Some changes could not be saved, so nothing was restored. Try again.`);
      return;
    }
    try {
      await restore.mutateAsync({ dir, file });
    } catch (error) {
      toast.error(message(error));
      // A restore that failed badly closes the campaign; go to the Start screen if so.
      const open = await queryClient.fetchQuery({ ...campaignQuery, staleTime: 0 });
      if (!open) {
        queryClient.removeQueries({ predicate: isCampaignScoped });
        await navigate({ to: '/' });
      }
      return;
    }
    await queryClient.resetQueries({ predicate: isCampaignScoped });
    toast.info(t`Backup restored.`);
    await navigate({ to: '/campaign' });
  }

  const restoreBackup = async (file: string) => {
    setBusy(true);
    try {
      await run(file);
    } finally {
      setBusy(false);
    }
  };
  return { restore: restoreBackup, busy };
}
