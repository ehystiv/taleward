import { convertFileSrc } from '@tauri-apps/api/core';
import { useCampaign } from '../features/campaign/api';
import { useAssets } from '../features/entities/assets';

/**
 * The campaign's background image behind the shell. The veil (92% of --surface-deep) keeps
 * --text at 12.9:1 and --text-muted at 4.7:1 even over a white image.
 */
export function CampaignBackground() {
  const backgroundId = useCampaign().data?.backgroundAssetId;
  const asset = useAssets().data?.find((a) => a.id === backgroundId);
  if (!asset) return null;
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10 bg-cover bg-center"
      style={{ backgroundImage: `url("${convertFileSrc(asset.path)}")` }}
    >
      <div className="absolute inset-0 bg-surface-deep/92" />
    </div>
  );
}
