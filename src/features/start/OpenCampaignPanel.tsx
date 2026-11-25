import { Trans, useLingui } from '@lingui/react/macro';
import { useNavigate } from '@tanstack/react-router';
import { FolderOpen } from 'lucide-react';
import { useCampaignChanging, useOpenCampaign } from '../campaign/api';
import { OpenError } from './OpenError';
import { ImportZipButton } from './ImportZipButton';
import { pickFolder } from './pickFolder';
import { ghostButton, panel, panelTitle } from '../../components/styles';

export function OpenCampaignPanel() {
  const { t } = useLingui();
  const navigate = useNavigate();
  const openCampaign = useOpenCampaign();
  const changing = useCampaignChanging();

  async function choose() {
    const dir = await pickFolder(t`Choose a campaign folder`);
    if (!dir) return;
    openCampaign.mutate(dir, { onSuccess: () => navigate({ to: '/campaign' }) });
  }

  return (
    <section className={panel} aria-labelledby="open-title">
      <h2 id="open-title" className={panelTitle}>
        <FolderOpen aria-hidden="true" size={20} />
        <Trans>Open a campaign</Trans>
      </h2>
      <p className="text-text-secondary">
        <Trans>Pick a campaign folder, or import a campaign exported as a zip.</Trans>
      </p>
      <OpenError error={openCampaign.error} dir={openCampaign.variables} />
      <div className="mt-auto flex flex-wrap gap-2">
        <button type="button" className={ghostButton} disabled={changing} onClick={choose}>
          <FolderOpen aria-hidden="true" size={16} />
          <Trans>Choose folder…</Trans>
        </button>
        <ImportZipButton />
      </div>
    </section>
  );
}
