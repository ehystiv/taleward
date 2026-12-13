import { useLingui } from '@lingui/react/macro';
import { RotateCcw } from 'lucide-react';
import { useState } from 'react';
import type { Backup } from '../../bindings';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { ghostButton } from '../../components/styles';
import { useCampaignChanging } from '../campaign/api';
import { useBackups, useRestore } from './backupsApi';

const tag = 'rounded-sm border border-border-faint px-2 py-0.5 text-xs text-text-secondary';

/** Backups of the open campaign (`dir` null) or of a folder, each with a confirmed Restore. */
export function BackupList({ dir, emptyText }: { dir: string | null; emptyText?: string }) {
  const { t, i18n } = useLingui();
  const { data: backups } = useBackups(dir);
  const { restore, unsaved, restoreAnyway, keepEditing } = useRestore(dir);
  const changing = useCampaignChanging();
  const [chosen, setChosen] = useState<Backup | null>(null);
  if (!backups) return null;
  const kinds = {
    Automatic: t`automatic`,
    Manual: t`manual`,
    BeforeRestore: t`before a restore (safety copy)`,
  };
  if (backups.length === 0) {
    return emptyText ? <p className="text-text-secondary">{emptyText}</p> : null;
  }

  const date = (backup: Backup) =>
    new Intl.DateTimeFormat(i18n.locale, { dateStyle: 'medium', timeStyle: 'short' }).format(
      new Date(backup.createdAt),
    );
  const size = (backup: Backup) =>
    new Intl.NumberFormat(i18n.locale, {
      style: 'unit',
      unit: 'kilobyte',
      maximumFractionDigits: 0,
    }).format(Math.max(1, backup.sizeBytes / 1024));

  return (
    <>
      <ul className="grid gap-1">
        {backups.map((backup) => (
          <li
            key={backup.file}
            className="flex flex-wrap items-center gap-3 rounded-sm border border-border-faint px-3 py-2"
          >
            <span className="font-num">{date(backup)}</span>
            <span className={tag}>{kinds[backup.kind]}</span>
            <span className={`${tag} font-num`}>{size(backup)}</span>
            <button
              type="button"
              className={`${ghostButton} ml-auto`}
              disabled={changing}
              aria-label={t`Restore the backup of ${date(backup)}`}
              onClick={() => setChosen(backup)}
            >
              <RotateCcw aria-hidden="true" size={16} />
              {t`Restore`}
            </button>
          </li>
        ))}
      </ul>
      {unsaved && (
        <ConfirmDialog
          title={t`Restore anyway?`}
          description={t`Some changes could not be saved and will be lost. Restore anyway?`}
          confirmLabel={t`Restore anyway`}
          onCancel={keepEditing}
          onConfirm={() => void restoreAnyway()}
        />
      )}
      {chosen && (
        <ConfirmDialog
          title={t`Restore the backup of ${date(chosen)}?`}
          description={
            dir === null
              ? t`Changes made after that date are lost. Before restoring, we save a copy of how it is now.`
              : t`Everything changed since then is replaced. The files the campaign has now are saved as a backup first or, if they cannot be read, kept in a folder named campaign.damaged-… inside the campaign folder.`
          }
          confirmLabel={t`Restore`}
          onCancel={() => setChosen(null)}
          onConfirm={() => {
            setChosen(null);
            void restore(chosen.file);
          }}
        />
      )}
    </>
  );
}
