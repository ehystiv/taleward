import { useLingui } from '@lingui/react/macro';
import { useQueries } from '@tanstack/react-query';
import { Folder, Trash2, Undo2 } from 'lucide-react';
import { useState } from 'react';
import { sectionOfType } from '../../app/sections';
import type { EntityType } from '../../bindings';
import type { EntitySummary } from '../entities/types';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { dangerButton, ghostButton } from '../../components/styles';
import { toast } from '../../components/toast-store';
import { useEmptyTrash, usePurgeEntity, useRestoreEntity, useTrash } from '../entities/api';
import { foldersQuery } from '../entities/folders';
import { flattenFolders } from '../entities/folderTree';
import { formatRelative } from '../entities/formatRelative';

type Confirm = { kind: 'purge'; entity: EntitySummary } | { kind: 'empty' };

export function TrashPage() {
  const { t, i18n } = useLingui();
  const rows = useTrash().data ?? [];
  const [filter, setFilter] = useState<EntityType | null>(null);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const restore = useRestoreEntity();
  const purge = usePurgeEntity();
  const emptyTrash = useEmptyTrash();

  const types = [...new Set(rows.map((r) => r.type))];
  const folderQueries = useQueries({ queries: types.map((type) => foldersQuery(type)) });
  const paths = new Map(
    folderQueries.flatMap((q) =>
      flattenFolders(q.data ?? []).map((n) => [n.folder.id, n.path.join(' / ')]),
    ),
  );
  const shown = filter ? rows.filter((r) => r.type === filter) : rows;

  async function runConfirmed() {
    const current = confirm;
    setConfirm(null);
    if (current?.kind === 'purge') await purge.mutateAsync(current.entity.id).catch(() => {});
    if (current?.kind === 'empty') await emptyTrash.mutateAsync().catch(() => {});
  }

  const chip = (active: boolean) =>
    `rounded-full border px-3 py-1 text-sm ${
      active
        ? 'border-gold bg-active-bg text-gold-light'
        : 'border-border-subtle text-text-secondary'
    }`;

  return (
    <section aria-labelledby="trash-title" className="flex max-w-5xl flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="trash-title" className="flex items-center gap-3 text-xl">
            <Trash2 aria-hidden="true" size={20} />
            {t`Trash`} <span className="font-num">({rows.length})</span>
          </h2>
          <p className="text-text-secondary">{t`Deleted entries stay here until you empty the Trash.`}</p>
        </div>
        <button
          type="button"
          className={dangerButton}
          disabled={rows.length === 0}
          onClick={() => setConfirm({ kind: 'empty' })}
        >
          <Trash2 aria-hidden="true" size={16} />
          {t`Empty Trash`}
        </button>
      </div>
      {rows.length === 0 ? (
        <div className="flex flex-col items-center gap-2 py-12 text-center">
          <Trash2 aria-hidden="true" size={32} className="text-text-muted" />
          <h3 className="text-lg">{t`The Trash is empty.`}</h3>
          <p className="text-text-secondary">{t`Deleted entries will appear here so you can restore them.`}</p>
        </div>
      ) : (
        <>
          <div role="group" aria-label={t`Filter by type`} className="flex flex-wrap gap-2">
            <button
              type="button"
              aria-pressed={filter === null}
              className={chip(filter === null)}
              onClick={() => setFilter(null)}
            >
              {t`All`} <span className="font-num">{rows.length}</span>
            </button>
            {types.map((type) => {
              const section = sectionOfType(type);
              return (
                <button
                  key={type}
                  type="button"
                  aria-pressed={filter === type}
                  className={chip(filter === type)}
                  onClick={() => setFilter(type)}
                >
                  {section ? i18n._(section.label) : type}{' '}
                  <span className="font-num">{rows.filter((r) => r.type === type).length}</span>
                </button>
              );
            })}
          </div>
          <ul aria-label={t`Deleted entries`} className="flex flex-col gap-2">
            {shown.map((row) => {
              const section = sectionOfType(row.type);
              const Icon = section?.icon ?? Trash2;
              const sectionName = section ? i18n._(section.label) : row.type;
              const folder = row.folderId ? paths.get(row.folderId) : undefined;
              return (
                <li
                  key={row.id}
                  className="flex flex-wrap items-center gap-3 rounded-md border border-border-faint border-l-[3px] bg-surface p-3"
                  style={{ borderLeftColor: section?.color }}
                >
                  <Icon aria-hidden="true" size={18} style={{ color: section?.color }} />
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate font-display" title={row.name}>
                      {row.name}
                    </span>
                    <span className="flex items-center gap-1 text-sm text-text-muted">
                      <Folder aria-hidden="true" size={13} />
                      {folder ? `${sectionName} / ${folder}` : sectionName}
                    </span>
                  </div>
                  {row.deletedAt && (
                    <span className="font-num text-sm text-text-muted">
                      {t`Deleted ${formatRelative(row.deletedAt, i18n.locale)}`}
                    </span>
                  )}
                  <button
                    type="button"
                    className={`${ghostButton} shrink-0`}
                    aria-label={t`Restore ${row.name}`}
                    onClick={() =>
                      restore.mutate(row.id, {
                        onSuccess: () => toast.info(t`"${row.name}" restored.`),
                      })
                    }
                  >
                    <Undo2 aria-hidden="true" size={16} />
                    {t`Restore`}
                  </button>
                  <button
                    type="button"
                    className={`${dangerButton} shrink-0`}
                    aria-label={t`Delete ${row.name} forever`}
                    title={t`Delete ${row.name} forever`}
                    onClick={() => setConfirm({ kind: 'purge', entity: row })}
                  >
                    <Trash2 aria-hidden="true" size={16} />
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
      {confirm?.kind === 'empty' && (
        <ConfirmDialog
          title={t`Empty the Trash?`}
          description={t`${rows.length} entries will be deleted for good. This can't be undone.`}
          confirmLabel={t`Empty Trash`}
          onConfirm={() => void runConfirmed()}
          onCancel={() => setConfirm(null)}
        />
      )}
      {confirm?.kind === 'purge' && (
        <ConfirmDialog
          title={t`Delete forever?`}
          description={t`"${confirm.entity.name}" will be deleted for good. This can't be undone.`}
          confirmLabel={t`Delete forever`}
          onConfirm={() => void runConfirmed()}
          onCancel={() => setConfirm(null)}
        />
      )}
    </section>
  );
}
