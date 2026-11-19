import { Trans, useLingui } from '@lingui/react/macro';
import { useNavigate } from '@tanstack/react-router';
import { open } from '@tauri-apps/plugin-dialog';
import { FolderOpen } from 'lucide-react';
import { useOpenCampaign } from '../campaign/api';
import { ErrorAlert } from './ErrorAlert';
import { ghostButton, panel, panelTitle } from './styles';

export function OpenCampaignPanel() {
  const { t } = useLingui();
  const navigate = useNavigate();
  const openCampaign = useOpenCampaign();

  async function choose() {
    const dir = await open({ directory: true, title: t`Choose a campaign folder` });
    if (!dir) return;
    openCampaign.mutate(dir, { onSuccess: () => navigate({ to: '/campaign' as string }) });
  }

  return (
    <section className={panel} aria-labelledby="open-title">
      <h2 id="open-title" className={panelTitle}>
        <FolderOpen aria-hidden="true" size={20} />
        <Trans>Open a campaign</Trans>
      </h2>
      <p className="text-text-secondary">
        <Trans>
          Pick a campaign folder. It can come from another computer: a campaign is just a folder you
          can copy.
        </Trans>
      </p>
      <ErrorAlert error={openCampaign.error} />
      <div className="mt-auto flex flex-wrap gap-2">
        <button type="button" className={ghostButton} onClick={choose}>
          <FolderOpen aria-hidden="true" size={16} />
          <Trans>Choose folder…</Trans>
        </button>
      </div>
    </section>
  );
}
