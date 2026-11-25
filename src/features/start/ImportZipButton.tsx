import { Trans, useLingui } from '@lingui/react/macro';
import { useNavigate } from '@tanstack/react-router';
import { FileArchive } from 'lucide-react';
import { ErrorAlert } from '../../components/ErrorAlert';
import { ghostButton } from '../../components/styles';
import { useCampaignChanging } from '../campaign/api';
import { useImportZip } from '../settings/transfer';
import { pickFile } from './pickFile';
import { pickFolder } from './pickFolder';

/** Picks a campaign zip, then the folder that will hold the campaign, and opens it. */
export function ImportZipButton() {
  const { t } = useLingui();
  const navigate = useNavigate();
  const importZip = useImportZip();
  const changing = useCampaignChanging();

  async function choose() {
    const zipPath = await pickFile(t`Choose a campaign zip`, t`Campaign zip`, 'zip');
    if (!zipPath) return;
    const parentDir = await pickFolder(t`Choose where to put the campaign`);
    if (!parentDir) return;
    importZip.mutate({ zipPath, parentDir }, { onSuccess: () => navigate({ to: '/campaign' }) });
  }

  return (
    <>
      <button type="button" className={ghostButton} disabled={changing} onClick={choose}>
        <FileArchive aria-hidden="true" size={16} />
        {importZip.isPending ? <Trans>Importing…</Trans> : <Trans>Import a zip…</Trans>}
      </button>
      {importZip.error && (
        <div className="basis-full">
          <ErrorAlert error={importZip.error} />
        </div>
      )}
    </>
  );
}
