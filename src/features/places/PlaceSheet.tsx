import type { Entity } from '../entities/types';
import { DescriptionText } from '../../components/section/DescriptionText';
import { EntityImage } from '../../components/section/EntityImage';

export function PlaceSheet({ place, color }: { place: Entity; color: string }) {
  return (
    <div className="grid gap-6 md:grid-cols-[16rem_minmax(0,1fr)]">
      <EntityImage
        assetId={place.imageAssetId}
        color={color}
        className="aspect-[3/4] w-full border border-gold/30 shadow-[0_0_24px_color-mix(in_srgb,var(--gold)_20%,transparent)]"
      />
      <DescriptionText doc={place.body} />
    </div>
  );
}
