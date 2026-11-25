import { useLingui } from '@lingui/react/macro';
import { ErrorAlert } from '../../components/ErrorAlert';
import { BackupList } from '../settings/BackupList';

const kindOf = (error: unknown) =>
  typeof error === 'object' && error !== null && 'kind' in error ? error.kind : undefined;

/**
 * Why a campaign did not open. When its database is damaged or gone, also the backups of its
 * folder to restore; a folder with no database says nothing about them unless it has some.
 */
export function OpenError({ error, dir }: { error: unknown; dir: string | undefined }) {
  const { t } = useLingui();
  const kind = kindOf(error);
  return (
    <>
      <ErrorAlert error={error} />
      {dir && kind === 'DamagedCampaign' && (
        <BackupList dir={dir} emptyText={t`This campaign has no backup to restore.`} />
      )}
      {dir && kind === 'NotACampaign' && <BackupList dir={dir} />}
    </>
  );
}
