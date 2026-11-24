import { Trans, useLingui } from '@lingui/react/macro';
import { Save } from 'lucide-react';
import { goldButton, hint } from '../../components/styles';
import { BackupList } from './BackupList';
import { MAX_BACKUPS, useBackups, useBackupWarning, useCreateBackup } from './backupsApi';

export function BackupsPage() {
  const { t } = useLingui();
  const { data: backups } = useBackups(null);
  const { data: warning } = useBackupWarning();
  const create = useCreateBackup();
  return (
    <>
      <div className="flex items-center gap-3">
        <h1 className="text-2xl">
          <Trans>Backups</Trans>
        </h1>
        <button
          type="button"
          className={`${goldButton} ml-auto`}
          disabled={create.isPending}
          onClick={() => create.mutate()}
        >
          <Save aria-hidden="true" size={16} />
          <Trans>Back up now</Trans>
        </button>
      </div>
      {warning && (
        <p role="alert" className="rounded-sm border border-danger/55 bg-danger/10 p-3">
          <Trans>The automatic backup made when this campaign was opened failed: {warning}</Trans>
        </p>
      )}
      <BackupList dir={null} emptyText={t`No backups yet. Back up now to make the first one.`} />
      {backups && backups.length > 0 && (
        <p className={hint}>
          <Trans>
            {backups.length} of {MAX_BACKUPS}. The oldest is removed when a new one does not fit.
          </Trans>
        </p>
      )}
    </>
  );
}
