import { useLingui } from '@lingui/react/macro';
import { Check, ImagePlus, Link, Search } from 'lucide-react';
import { useState } from 'react';
import type { Asset } from '../../features/entities/types';
import { thumbUrl, useAssets, useImportImages } from '../../features/entities/assets';
import { pickImages } from '../../features/entities/pickImages';
import { ShowToPlayersButton } from '../../features/player/gm/ShowToPlayersButton';
import { Modal } from '../Modal';
import { ghostButton, goldButton, textInput } from '../styles';
import { useReuseNotice } from './useReuseNotice';

interface CollectionDialogProps {
  selectedId: string | null;
  onUse: (asset: Asset) => void;
  onClose: () => void;
}

const formatSize = (bytes: number) =>
  bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
    : `${Math.round(bytes / 1024)} KB`;

/** The campaign's image library: search, filter, pick one. */
export function CollectionDialog({ selectedId, onUse, onClose }: CollectionDialogProps) {
  const { t } = useLingui();
  const assets = useAssets().data ?? [];
  const importImages = useImportImages();
  const noticeIfReused = useReuseNotice();
  const [query, setQuery] = useState('');
  const [unusedOnly, setUnusedOnly] = useState(false);
  const [pickedId, setPickedId] = useState<string | null>(selectedId);

  const unused = assets.filter((a) => a.usedBy === 0);
  const needle = query.trim().toLowerCase();
  const shown = (unusedOnly ? unused : assets)
    .filter((a) => a.name.toLowerCase().includes(needle))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const picked = assets.find((a) => a.id === pickedId);

  async function importMore() {
    const paths = await pickImages(true);
    if (paths.length === 0) return;
    const imported = await importImages.mutateAsync(paths).catch(() => []);
    noticeIfReused(imported);
    const last = imported.at(-1);
    if (last) setPickedId(last.asset.id);
  }

  const chip = (active: boolean) =>
    `rounded-full border px-3 py-1 text-sm ${
      active
        ? 'border-gold bg-active-bg text-gold-light'
        : 'border-border-subtle text-text-secondary'
    }`;

  return (
    <Modal
      size="xl"
      title={t`Collection`}
      onClose={onClose}
      headerExtra={
        <button type="button" className={ghostButton} onClick={() => void importMore()}>
          <ImagePlus aria-hidden="true" size={16} />
          {t`Import images…`}
        </button>
      }
      footer={
        <>
          <div className="mr-auto flex min-w-0 flex-col text-sm" aria-live="polite">
            {picked ? (
              <>
                <span className="truncate font-num">{picked.name}</span>
                <span className="flex flex-wrap gap-x-3 font-num text-text-muted">
                  <span>{formatSize(picked.sizeBytes)}</span>
                  {picked.width && picked.height && (
                    <span>{`${picked.width}×${picked.height}`}</span>
                  )}
                  <span title={t`SHA-256 of the file contents`}>
                    {`sha256 ${picked.sha256.slice(0, 4)}…${picked.sha256.slice(-4)}`}
                  </span>
                  <span>{t`used by ${picked.usedBy}`}</span>
                </span>
              </>
            ) : (
              <span className="text-text-muted">{t`Select an image.`}</span>
            )}
          </div>
          {picked && <ShowToPlayersButton assetId={picked.id} title={picked.name} />}
          <button type="button" className={ghostButton} onClick={onClose}>
            {t`Cancel`}
          </button>
          <button
            type="button"
            className={goldButton}
            disabled={!picked}
            onClick={() => picked && onUse(picked)}
          >
            <Check aria-hidden="true" size={16} />
            {t`Use image`}
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex min-w-48 flex-1 items-center gap-2">
            <Search aria-hidden="true" size={16} className="text-text-muted" />
            <input
              type="search"
              className={textInput}
              placeholder={t`Search by file name`}
              aria-label={t`Search by file name`}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <div role="group" aria-label={t`Filter`} className="flex gap-2">
            <button
              type="button"
              aria-pressed={!unusedOnly}
              className={chip(!unusedOnly)}
              onClick={() => setUnusedOnly(false)}
            >
              {t`All`} <span className="font-num">{assets.length}</span>
            </button>
            <button
              type="button"
              aria-pressed={unusedOnly}
              className={chip(unusedOnly)}
              onClick={() => setUnusedOnly(true)}
            >
              {t`Unused`} <span className="font-num">{unused.length}</span>
            </button>
          </div>
        </div>
        {shown.length === 0 ? (
          <p className="italic text-text-secondary">{t`No images found.`}</p>
        ) : (
          <ul
            aria-label={t`Images`}
            className="grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-3"
          >
            {shown.map((a) => (
              <li key={a.id}>
                <button
                  type="button"
                  aria-pressed={a.id === pickedId}
                  aria-label={a.name}
                  onClick={() => setPickedId(a.id)}
                  className={`relative flex w-full flex-col gap-1 rounded-sm border p-1.5 text-left ${
                    a.id === pickedId
                      ? 'border-gold bg-active-bg'
                      : 'border-border-faint hover:border-border-subtle'
                  }`}
                >
                  <img
                    src={thumbUrl(a)}
                    alt=""
                    className="aspect-square w-full rounded-sm object-cover"
                  />
                  {a.usedBy > 0 && (
                    <span className="absolute left-2.5 top-2.5 inline-flex items-center gap-1 rounded-full bg-surface-deep/80 px-2 text-xs">
                      <Link aria-hidden="true" size={11} />
                      {t`used by ${a.usedBy}`}
                    </span>
                  )}
                  <span className="truncate font-num text-xs">{a.name}</span>
                  <span className="font-num text-xs text-text-muted">
                    {a.width && a.height ? `${a.width}×${a.height}` : ''}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  );
}
