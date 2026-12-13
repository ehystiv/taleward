import { Trans, useLingui } from '@lingui/react/macro';
import { getCurrentWebview } from '@tauri-apps/api/webview';
import { FileUp, UploadCloud } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { ErrorAlert } from '../../components/ErrorAlert';
import { toast } from '../../components/toast-store';
import { goldButton, hint, panel } from '../../components/styles';
import { useImportSystem } from './api';
import { pickSystemFile } from './files';

export function ImportPanel() {
  const { t } = useLingui();
  const importSystem = useImportSystem();
  const [dragging, setDragging] = useState(false);
  const { mutate } = importSystem;
  const importPath = useCallback(
    (path: string) =>
      mutate(path, {
        onSuccess: ({ system, replaced }) =>
          toast.info(
            replaced
              ? t`Updated ${system.name} ${system.version}`
              : t`Imported ${system.name} ${system.version}`,
          ),
      }),
    [mutate, t],
  );

  // OS file drops reach the webview as a Tauri event, not as DOM drag events.
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let disposed = false;
    void getCurrentWebview()
      .onDragDropEvent(({ payload }) => {
        setDragging(payload.type === 'enter' || payload.type === 'over');
        if (payload.type === 'drop' && payload.paths[0]) importPath(payload.paths[0]);
      })
      .then((stop) => (disposed ? stop() : (unlisten = stop)))
      .catch(() => {});
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [importPath]);

  async function browse() {
    const path = await pickSystemFile(t`Import a system file`, t`Game system`);
    if (path) importPath(path);
  }

  return (
    <section className={panel} aria-labelledby="import-title">
      <h2 id="import-title" className="text-lg">
        <Trans>Import</Trans>
      </h2>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={goldButton} onClick={browse}>
          <FileUp aria-hidden="true" size={15} />
          <Trans>Import a system file…</Trans>
        </button>
        <span className={hint}>
          <Trans>
            Format version 3 · <span className="font-num">.taleward-system.json</span> · files in
            versions 1 and 2 are upgraded on import
          </Trans>
        </span>
      </div>
      <div
        role="button"
        tabIndex={0}
        aria-label={t`Drop a .taleward-system.json file or press Enter to browse`}
        onClick={browse}
        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && browse()}
        className={`flex cursor-pointer flex-col items-center gap-1 rounded-md border border-dashed px-4 py-6 text-center ${
          dragging ? 'border-gold bg-gold/10' : 'border-gold/55'
        }`}
      >
        <UploadCloud aria-hidden="true" size={26} className="text-gold" />
        <span>
          <Trans>
            Drop a <span className="font-num">.taleward-system.json</span> file
          </Trans>
        </span>
        <span className="font-num text-xs text-text-muted">
          <Trans>or press Enter to browse</Trans>
        </span>
      </div>
      <ErrorAlert error={importSystem.error} />
    </section>
  );
}
