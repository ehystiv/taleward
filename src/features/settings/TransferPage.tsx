import { Trans, useLingui } from '@lingui/react/macro';
import { FileArchive, FileText, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { goldButton, panel, panelTitle } from '../../components/styles';
import { toast } from '../../components/toast-store';
import { useCampaign } from '../campaign/api';
import { pickSavePath } from '../start/pickFile';
import { pickFolder } from '../start/pickFolder';
import { PackCards } from './packs/PackCards';
import {
  useExportingKind,
  useExporting,
  useExportMarkdown,
  useExportZip,
  useSavePending,
} from './transfer';

interface CardProps {
  icon: LucideIcon;
  title: string;
  children: ReactNode;
  button: string;
  runningText: string;
  running: boolean;
  busy: boolean;
  onClick: () => void;
}

function ExportCard({
  icon: Icon,
  title,
  children,
  button,
  runningText,
  running,
  busy,
  onClick,
}: CardProps) {
  return (
    <section className={panel} aria-label={title}>
      <h2 className={panelTitle}>
        <Icon aria-hidden="true" size={20} />
        {title}
      </h2>
      <p className="text-text-secondary">{children}</p>
      <div className="mt-auto">
        <button type="button" className={goldButton} disabled={busy} onClick={onClick}>
          {running ? runningText : button}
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
    if (!ok) toast.error(t`Some changes could not be saved, so nothing was exported. Try again.`);
    return ok;
  };
}

function ZipCard() {
  const { t } = useLingui();
  const saved = useSavedFirst();
  const { data: campaign } = useCampaign();
  const exportZip = useExportZip();
  const busy = useExporting();
  const running = useExportingKind('zip');

  async function run() {
    // A slash in the name would be read as a folder.
    const name = (campaign?.name ?? t`campaign`).replace(/[\\/:]/g, '-');
    const dest = await pickSavePath(`${name}.zip`, t`Campaign zip`, 'zip');
    if (!dest || !(await saved())) return;
    exportZip.mutate(dest);
  }

  return (
    <ExportCard
      icon={FileArchive}
      title={t`Campaign zip`}
      button={t`Export zip…`}
      runningText={t`Exporting…`}
      running={running}
      busy={busy}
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
  const busy = useExporting();
  const running = useExportingKind('markdown');

  async function run() {
    const parent = await pickFolder(t`Choose where to save the Markdown folder`);
    if (!parent || !(await saved())) return;
    exportMarkdown.mutate(parent);
  }

  return (
    <ExportCard
      icon={FileText}
      title={t`Markdown`}
      button={t`Export markdown…`}
      runningText={t`Exporting…`}
      running={running}
      busy={busy}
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
