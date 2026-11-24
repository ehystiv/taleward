import { Trans, useLingui } from '@lingui/react/macro';
import { sectionOfType } from '../../../app/sections';
import { ErrorAlert } from '../../../components/ErrorAlert';
import { Modal } from '../../../components/Modal';
import { ghostButton, goldButton, hint } from '../../../components/styles';
import { toast } from '../../../components/toast-store';
import { useImportPack, usePackImportPreview } from './api';

function Count({ name, value }: { name: string; value: number }) {
  return (
    <li className="flex items-center justify-between rounded-sm border border-border-faint px-3 py-2">
      <span>{name}</span>
      <span className="font-num">{value}</span>
    </li>
  );
}

/** Shows what a pack holds and asks before adding it to the campaign. */
export function ImportPackDialog({ path, onClose }: { path: string; onClose: () => void }) {
  const { t, i18n } = useLingui();
  const preview = usePackImportPreview(path);
  const importing = useImportPack();
  const pack = preview.data;
  const otherSystem =
    pack?.systemName && pack.systemName !== pack.campaignSystem ? pack.systemName : null;

  function add() {
    importing.mutate(path, {
      onSuccess: ({ entities, maps }) => {
        toast.info(t`Imported ${entities} entries and ${maps} maps`);
        onClose();
      },
    });
  }

  return (
    <Modal
      title={pack ? t`Import ${pack.meta.name}?` : t`Import a content pack`}
      size="sm"
      onClose={onClose}
      footer={
        <>
          <button type="button" className={`${ghostButton} ml-auto`} onClick={onClose}>
            <Trans>Cancel</Trans>
          </button>
          <button
            type="button"
            className={goldButton}
            disabled={!pack || importing.isPending}
            onClick={add}
          >
            <Trans>Import</Trans>
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <ErrorAlert error={preview.error ?? importing.error} />
        {pack && (
          <>
            <p className={hint}>
              <Trans>
                Version <span className="font-num">{pack.meta.version}</span>
              </Trans>
              {pack.meta.author && <Trans> · by {pack.meta.author}</Trans>}
              {pack.meta.license && <> · {pack.meta.license}</>}
            </p>
            <ul className="flex flex-col gap-1">
              {pack.counts.map(({ entityType, count }) => (
                <Count
                  key={entityType}
                  name={i18n._(sectionOfType(entityType)!.label)}
                  value={count}
                />
              ))}
              <Count name={t`Maps`} value={pack.maps} />
              <Count name={t`Images`} value={pack.images} />
            </ul>
            {otherSystem && (
              <p className={hint}>
                <Trans>
                  Made for {otherSystem}; this campaign uses {pack.campaignSystem}. Stats that{' '}
                  {pack.campaignSystem} does not have are kept as &quot;other fields&quot;.
                </Trans>
              </p>
            )}
            {pack.worldMapBecomesInteractive && (
              <p className={hint}>
                <Trans>
                  This campaign already has a world map, so the pack&apos;s world map becomes an
                  ordinary map.
                </Trans>
              </p>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
