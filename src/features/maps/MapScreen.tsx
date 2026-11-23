import { useLingui } from '@lingui/react/macro';
import { Link } from '@tanstack/react-router';
import { ArrowLeft } from 'lucide-react';
import { useMap, useMapChanges } from './api';

/** A single map. The canvas replaces this body. */
export function MapScreen({ mapId }: { mapId: string }) {
  const { t } = useLingui();
  const map = useMap(mapId).data?.map;
  useMapChanges();
  return (
    <section aria-labelledby="map-title" className="flex flex-col gap-4">
      <Link to="/campaign/map" className="inline-flex items-center gap-2 text-text-secondary">
        <ArrowLeft aria-hidden="true" size={16} />
        {t`Map Mode`}
      </Link>
      <h2 id="map-title" className="text-xl">
        {map?.name}
      </h2>
    </section>
  );
}
