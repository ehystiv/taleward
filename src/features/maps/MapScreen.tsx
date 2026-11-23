import { useLingui } from '@lingui/react/macro';
import { Link } from '@tanstack/react-router';
import { ArrowLeft, Maximize, ZoomIn, ZoomOut } from 'lucide-react';
import { useRef, useState } from 'react';
import { iconButton } from '../../components/styles';
import { useMap, useMapChanges } from './api';
import { MapCanvas, type MapCanvasHandle } from './canvas/MapCanvas';
import type { MapTool } from './canvas/types';

const ZOOM_STEP = 1.25;

export function MapScreen({ mapId }: { mapId: string }) {
  const { t } = useLingui();
  const detail = useMap(mapId).data;
  useMapChanges();
  const canvas = useRef<MapCanvasHandle>(null);
  // Tool buttons arrive with the Map Mode toolbar.
  const [tool] = useState<MapTool>('select');

  return (
    <section aria-labelledby="map-title" className="flex flex-col gap-4">
      <div className="flex items-center gap-4">
        <Link to="/campaign/map" className="inline-flex items-center gap-2 text-text-secondary">
          <ArrowLeft aria-hidden="true" size={16} />
          {t`Map Mode`}
        </Link>
        <h2 id="map-title" className="text-xl">
          {detail?.map.name}
        </h2>
      </div>
      {detail && (
        <div className="relative h-[calc(100dvh-14rem)] min-h-96 overflow-hidden rounded-sm border border-border-faint bg-surface-deep">
          <MapCanvas
            key={mapId}
            ref={canvas}
            detail={detail}
            tool={tool}
            onSelect={() => {}}
            onContextMenu={() => {}}
            onBackgroundClick={() => {}}
          />
          <div
            role="group"
            aria-label={t`Zoom`}
            className="absolute right-3 bottom-3 flex flex-col rounded-sm border border-border-subtle bg-surface-modal/90"
          >
            <button
              type="button"
              className={iconButton}
              aria-label={t`Zoom in`}
              onClick={() => canvas.current?.zoomBy(ZOOM_STEP)}
            >
              <ZoomIn size={18} />
            </button>
            <button
              type="button"
              className={iconButton}
              aria-label={t`Zoom out`}
              onClick={() => canvas.current?.zoomBy(1 / ZOOM_STEP)}
            >
              <ZoomOut size={18} />
            </button>
            <button
              type="button"
              className={iconButton}
              aria-label={t`Fit map to screen`}
              onClick={() => canvas.current?.fit()}
            >
              <Maximize size={18} />
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
