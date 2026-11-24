import { useLingui } from '@lingui/react/macro';
import { Images, Upload } from 'lucide-react';
import { useState } from 'react';
import { useImportImages } from '../../features/entities/assets';
import { pickImages } from '../../features/entities/pickImages';
import { ghostButton } from '../styles';
import { CollectionDialog } from './CollectionDialog';
import { EntityImage } from './EntityImage';
import { useReuseNotice } from './useReuseNotice';

interface ImageFieldProps {
  value: string | null;
  onChange: (assetId: string | null) => void;
  color: string;
  /** Size and shape of the preview; a portrait by default. */
  frameClassName?: string;
}

/** Portrait frame with Upload, From Collection and Remove. */
export function ImageField({
  value,
  onChange,
  color,
  frameClassName = 'aspect-[3/4] w-full',
}: ImageFieldProps) {
  const { t } = useLingui();
  const [browsing, setBrowsing] = useState(false);
  const importImages = useImportImages();
  const noticeIfReused = useReuseNotice();

  async function upload() {
    const [path] = await pickImages(false);
    if (!path) return;
    const imported = await importImages.mutateAsync([path]).catch(() => []);
    noticeIfReused(imported);
    if (imported[0]) onChange(imported[0].asset.id);
  }

  return (
    <div className="flex flex-col gap-3">
      <EntityImage
        assetId={value}
        color={color}
        className={`${frameClassName} border border-border-subtle`}
      />
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={ghostButton} onClick={() => void upload()}>
          <Upload aria-hidden="true" size={16} />
          {t`Upload image`}
        </button>
        <button type="button" className={ghostButton} onClick={() => setBrowsing(true)}>
          <Images aria-hidden="true" size={16} />
          {t`From Collection`}
        </button>
        {value && (
          <button
            type="button"
            className="text-sm text-text-secondary underline hover:text-danger"
            onClick={() => onChange(null)}
          >
            {t`Remove`}
          </button>
        )}
      </div>
      <p className="text-sm text-text-muted">{t`PNG, JPG, WebP or GIF. Stored inside the campaign folder.`}</p>
      {browsing && (
        <CollectionDialog
          selectedId={value}
          onClose={() => setBrowsing(false)}
          onUse={(asset) => {
            onChange(asset.id);
            setBrowsing(false);
          }}
        />
      )}
    </div>
  );
}
