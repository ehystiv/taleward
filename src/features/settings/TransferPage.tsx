import { Trans, useLingui } from '@lingui/react/macro';
import { FileArchive, FileText, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { ErrorAlert } from '../../components/ErrorAlert';
import { goldButton, panel, panelTitle } from '../../components/styles';
import { toast } from '../../components/toast-store';
import { useCampaign } from '../campaign/api';
import { pickSavePath } from '../start/pickFile';
import { pickFolder } from '../start/pickFolder';
import { PackCards } from './packs/PackCards';
import { useExportMarkdown, useExportZip, useSavePending } from './transfer';

interface CardProps {
  icon: LucideIcon;
  title: string;
  children: ReactNode;
  button: string;
  running: string;
  pending: boolean;
  error: unknown;
  onClick: () => void;
}

function ExportCard({
  icon: Icon,
  title,
  children,
  button,
  running,
  pending,
  error,
  onClick,
}: CardProps) {
  return (
    <section className={panel} aria-label={title}>
      <h2 className={panelTitle}>
        <Icon aria-hidden="true" size={20} />
        {title}
      </h2>
      <p className="text-text-secondary">{children}</p>
      <ErrorAlert error={error} />
      <div className="mt-auto">
        <button type="button" className={goldButton} disabled={pending} onClick={onClick}>
          {pending ? running : button}
        </button>
      </div>
    </section>
  );
}

/** Edits still being saved must be in the export; if one failed, nothing is exported. */
function useSavedFirst() {
  const { t } = useLingui();
  const savePending = useSavePending();
  return async () => {
    const ok = await savePending();
    if (!ok) toast.error(t`Some changes could not be saved yet, so nothing was exported.`);
    return ok;
  };
}

function ZipCard() {
  const { t } = useLingui();
  const saved = useSavedFirst();
  const { data: campaign } = useCampaign();
  const exportZip = useExportZip();

  async function run() {
    const name = (campaign?.name ?? t`campaign`).replace(/[\\/:*?"<>|]/g, '-');
    const dest = await pickSavePath(`${name}.zip`, t`Campaign zip`, 'zip');
    if (!dest || !(await saved())) return;
    exportZip.mutate(dest, { onSuccess: () => toast.info(t`Exported to ${dest}`) });
  }

  return (
    <ExportCard
      icon={FileArchive}
      title={t`Campaign zip`}
      button={t`Export zip…`}
      running={t`Exporting…`}
      pending={exportZip.isPending}
      error={exportZip.error}
      onClick={run}
    >
      <Trans>Everything in one file, to move to another computer or keep elsewhere.</Trans>
    </ExportCard>
  );
}

function MarkdownCard() {
  const { t } = useLingui();
  const saved = useSavedFirst();
  const exportMarkdown = useExportMarkdown();

  async function run() {
    const parent = await pickFolder(t`Choose where to save the Markdown folder`);
    if (!parent || !(await saved())) return;
    exportMarkdown.mutate(parent, { onSuccess: ({ path }) => toast.info(t`Exported to ${path}`) });
  }

  return (
    <ExportCard
      icon={FileText}
      title={t`Markdown`}
      button={t`Export markdown…`}
      running={t`Exporting…`}
      pending={exportMarkdown.isPending}
      error={exportMarkdown.error}
      onClick={run}
    >
      <Trans>
        Readable notes for Obsidian or any text editor. It cannot be imported back, and the Trash is
        left out.
      </Trans>
    </ExportCard>
  );
}

export function TransferPage() {
  return (
    <>
      <h1 className="text-2xl">
        <Trans>Import and export</Trans>
      </h1>
      <div className="grid grid-cols-2 items-start gap-4 max-[900px]:grid-cols-1">
        <ZipCard />
        <MarkdownCard />
        <PackCards />
      </div>
    </>
  );
}
