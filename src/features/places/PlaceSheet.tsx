import { useLingui } from '@lingui/react/macro';
import { SheetTitle } from '../../components/section/SheetParts';
import { EntityImage } from '../../components/section/EntityImage';
import { RichText } from '../../editor/RichText';
import type { Entity, EntitySummary } from '../entities/types';
import { useOpenEntity } from '../entities/useOpenEntity';
import { usePlaceTree } from './api';

function PlaceList({ title, places }: { title: string; places: EntitySummary[] }) {
  const open = useOpenEntity();
  if (places.length === 0) return null;
  return (
    <section aria-label={title} className="grid gap-2">
      <SheetTitle>{title}</SheetTitle>
      <ul className="grid gap-0.5">
        {places.map((place) => (
          <li key={place.id}>
            <button
              type="button"
              className="rounded-sm px-2 py-1 text-left hover:bg-active-bg hover:text-gold-light"
              onClick={() => open(place)}
            >
              {place.name}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function PlaceSheet({ place, color }: { place: Entity; color: string }) {
  const { t } = useLingui();
  const tree = usePlaceTree(place.id).data;
  return (
    <div className="grid gap-6 md:grid-cols-[16rem_minmax(0,1fr)]">
      <EntityImage
        assetId={place.imageAssetId}
        color={color}
        className="aspect-[3/4] w-full border border-gold/30 shadow-[0_0_24px_color-mix(in_srgb,var(--gold)_20%,transparent)]"
      />
      <div className="flex min-w-0 flex-col gap-4">
        <RichText doc={place.body} />
        {tree && (
          <>
            <PlaceList title={t`Located in`} places={tree.parent ? [tree.parent] : []} />
            <PlaceList title={t`Contains`} places={tree.children} />
          </>
        )}
      </div>
    </div>
  );
}
