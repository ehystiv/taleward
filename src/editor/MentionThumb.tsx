import { thumbUrl, useAssets } from '../features/entities/assets';

/** Thumbnail, or a colored dot when the entity has no image. */
export function MentionThumb({
  assetId,
  className = 'size-3.5',
}: {
  assetId: string | null;
  className?: string;
}) {
  const asset = useAssets().data?.find((a) => a.id === assetId);
  return (
    <span
      aria-hidden="true"
      className={`inline-block shrink-0 self-center overflow-hidden rounded-full bg-[var(--lc)] ${className}`}
    >
      {asset && <img src={thumbUrl(asset)} alt="" className="size-full object-cover" />}
    </span>
  );
}
