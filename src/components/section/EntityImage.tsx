import type { CSSProperties } from 'react';
import { thumbUrl, useAssets } from '../../features/entities/assets';

interface EntityImageProps {
  assetId: string | null;
  /** CSS color (a token variable) tinting the placeholder. */
  color: string;
  className?: string;
}

const placeholder =
  'radial-gradient(circle at 30% 25%, color-mix(in srgb, var(--cat) 55%, transparent), transparent 60%), linear-gradient(160deg, var(--surface-inset), var(--surface-deep))';

/** The entity's image, or a tinted gradient when it has none. Sized by the caller. */
export function EntityImage({ assetId, color, className = '' }: EntityImageProps) {
  const assets = useAssets();
  const asset = assetId ? assets.data?.find((a) => a.id === assetId) : undefined;
  const style = { '--cat': color, background: placeholder } as CSSProperties;
  return (
    <div className={`overflow-hidden rounded-sm ${className}`} style={style}>
      {asset && <img src={thumbUrl(asset)} alt="" className="size-full object-cover" />}
    </div>
  );
}
