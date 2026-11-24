import { useLingui } from '@lingui/react/macro';
import { queryOptions, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { commands } from '../../bindings';
import { toast } from '../../components/toast-store';
import { useRestoreBackup } from '../campaign/api';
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
 * Returns a function that restores a backup. Pending autosaves are finished first, so nothing
 * from the old state is written into the restored one; then the Dashboard opens.
 */
export function useRestore(dir: string | null) {
  const { t } = useLingui();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const message = useErrorMessage();
  const restore = useRestoreBackup();
  return async (file: string) => {
    const settled = watchAutosaves(queryClient);
    if (!(await settled())) {
      toast.error(t`Some changes could not be saved, so nothing was restored. Try again.`);
      return;
    }
    try {
      await restore.mutateAsync({ dir, file });
    } catch (error) {
      toast.error(message(error));
      return;
    }
    toast.info(t`Backup restored.`);
    await navigate({ to: '/campaign' });
  };
}
