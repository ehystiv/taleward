import { useLingui } from '@lingui/react/macro';
import { ErrorAlert } from '../../components/ErrorAlert';
import { BackupList } from '../settings/BackupList';

/** Why a campaign did not open; for a damaged one, also the backups of its folder to restore. */
export function OpenError({ error, dir }: { error: unknown; dir: string | undefined }) {
  const { t } = useLingui();
  const damaged =
    typeof error === 'object' && error !== null && 'kind' in error
      ? error.kind === 'DamagedCampaign'
      : false;
  return (
    <>
      <ErrorAlert error={error} />
      {damaged && dir && (
        <BackupList dir={dir} emptyText={t`This campaign has no backup to restore.`} />
      )}
    </>
  );
}
