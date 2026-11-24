import { Trans, useLingui } from '@lingui/react/macro';
import { Package, PackageOpen } from 'lucide-react';
import { useState } from 'react';
import { ghostButton, panel, panelTitle } from '../../../components/styles';
import { pickFile } from '../../start/pickFile';
import { ExportPackDialog } from './ExportPackDialog';
import { ImportPackDialog } from './ImportPackDialog';

/** The two content pack cards of the Import and export page, with their dialogs. */
export function PackCards() {
  const { t } = useLingui();
  const [exporting, setExporting] = useState(false);
  const [importPath, setImportPath] = useState<string | null>(null);

  async function choose() {
    setImportPath(await pickFile(t`Choose a content pack`, t`Content pack`, 'zip'));
  }

  return (
    <>
      <section className={panel} aria-labelledby="pack-export-title">
        <h2 id="pack-export-title" className={panelTitle}>
          <Package aria-hidden="true" size={18} />
          <Trans>Export a content pack</Trans>
        </h2>
        <p className="text-sm text-text-secondary">
          <Trans>Share part of the campaign: an adventure, a town, a set of items.</Trans>
        </p>
        <div>
          <button type="button" className={ghostButton} onClick={() => setExporting(true)}>
            <Trans>Choose what to export…</Trans>
          </button>
        </div>
      </section>
      <section className={panel} aria-labelledby="pack-import-title">
        <h2 id="pack-import-title" className={panelTitle}>
          <PackageOpen aria-hidden="true" size={18} />
          <Trans>Import a content pack</Trans>
        </h2>
        <p className="text-sm text-text-secondary">
          <Trans>Adds the entries and maps of a pack to this campaign.</Trans>
        </p>
        <div>
          <button type="button" className={ghostButton} onClick={choose}>
            <Trans>Choose a pack…</Trans>
          </button>
        </div>
      </section>
      {exporting && <ExportPackDialog onClose={() => setExporting(false)} />}
      {importPath && <ImportPackDialog path={importPath} onClose={() => setImportPath(null)} />}
    </>
  );
}
