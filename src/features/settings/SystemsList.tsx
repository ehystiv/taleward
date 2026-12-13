import { Trans, useLingui } from '@lingui/react/macro';
import { Link } from '@tanstack/react-router';
import { Copy, Download, Pencil, Trash2, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import type { SystemSummary } from '../../bindings';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { ErrorAlert } from '../../components/ErrorAlert';
import { toast } from '../../components/toast-store';
import { hint, panel } from '../../components/styles';
import { useCampaignSystem, useLibrary, useRemoveSystem } from './api';
import { DuplicateDialog } from './DuplicateDialog';
import { InUseChip, OriginChip, SystemMeta } from './SystemChips';
import { useExportFlow } from './useExportFlow';

const action =
  'inline-flex items-center gap-1 rounded-sm px-2 py-1 font-display text-xs tracking-[0.06em] [font-variant:small-caps] text-text-secondary hover:bg-active-bg hover:text-gold-light';

export function SystemsList() {
  const { t } = useLingui();
  const { data } = useLibrary();
  const { data: current } = useCampaignSystem();
  const { exportSystem, error: exportError } = useExportFlow();
  const remove = useRemoveSystem();
  const [duplicating, setDuplicating] = useState<SystemSummary | null>(null);
  const [removing, setRemoving] = useState<SystemSummary | null>(null);

  const systems = data?.systems ?? [];
  return (
    <section className={panel} aria-labelledby="available-title">
      <header className="flex flex-wrap items-center gap-3">
        <h2 id="available-title" className="text-lg">
          <Trans>Available systems</Trans>
        </h2>
        <span className={`${hint} ml-auto`}>
          <Trans>{systems.length} systems</Trans>
        </span>
      </header>
      <p className={hint}>
        <Trans>
          Imported systems live in Taleward's library on this computer. A campaign keeps its own
          copy of the system it uses, so removing or editing a system here never changes an existing
          campaign.
        </Trans>
      </p>
      <ul aria-label={t`Available systems`} className="flex flex-col">
        {systems.map((s) => (
          <li
            key={s.id}
            className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 border-t border-border-faint py-3 first:border-t-0 max-[760px]:grid-cols-1"
          >
            <div className="flex flex-col gap-1">
              <div className="flex flex-wrap items-center gap-2 font-display">
                {s.name}
                <OriginChip origin={s.origin} />
                {s.id === current?.id && <InUseChip />}
              </div>
              <SystemMeta version={s.version} author={s.author} license={s.license} />
            </div>
            <div className="flex flex-wrap justify-end gap-1 max-[760px]:justify-start">
              <button type="button" className={action} onClick={() => exportSystem(s)}>
                <Download aria-hidden="true" size={13} />
                <Trans>Export</Trans>
                <span className="sr-only">{s.name}</span>
              </button>
              <button
                type="button"
                className={`${action} text-act-duplicate`}
                title={t`Duplicate to edit`}
                onClick={() => setDuplicating(s)}
              >
                <Copy aria-hidden="true" size={13} />
                <Trans>Duplicate</Trans>
                <span className="sr-only">{s.name}</span>
              </button>
              {s.origin === 'library' && (
                <>
                  <Link
                    to="/campaign/settings/systems/$systemId"
                    params={{ systemId: s.id }}
                    className={action}
                  >
                    <Pencil aria-hidden="true" size={13} />
                    <Trans>Edit</Trans>
                    <span className="sr-only">{s.name}</span>
                  </Link>
                  <button
                    type="button"
                    className={`${action} text-danger`}
                    onClick={() => setRemoving(s)}
                  >
                    <Trash2 aria-hidden="true" size={13} />
                    <Trans>Remove</Trans>
                    <span className="sr-only">{s.name}</span>
                  </button>
                </>
              )}
            </div>
          </li>
        ))}
      </ul>
      {data && data.broken.length > 0 && (
        <div
          role="region"
          aria-label={t`Files that could not be loaded`}
          className="flex flex-col gap-2 rounded-sm border border-act-move/60 bg-act-move/10 p-3"
        >
          <p className="flex items-center gap-2 font-display text-act-move">
            <TriangleAlert aria-hidden="true" size={16} />
            <Trans>These library files could not be loaded</Trans>
          </p>
          <ul className="flex flex-col gap-1">
            {data.broken.map((b) => (
              <li key={b.file}>
                <span className="font-num text-xs">{b.file}</span>
                {': '}
                {b.reason}
              </li>
            ))}
          </ul>
        </div>
      )}
      <ErrorAlert error={exportError ?? remove.error} />
      {duplicating && <DuplicateDialog source={duplicating} onClose={() => setDuplicating(null)} />}
      {removing && (
        <ConfirmDialog
          title={t`Remove ${removing.name}?`}
          description={t`Campaigns that use it keep their own copy.`}
          confirmLabel={t`Remove`}
          onCancel={() => setRemoving(null)}
          onConfirm={() => {
            remove.mutate(removing.id, {
              onSuccess: () => toast.info(t`Removed ${removing.name}`),
            });
            setRemoving(null);
          }}
        />
      )}
    </section>
  );
}
