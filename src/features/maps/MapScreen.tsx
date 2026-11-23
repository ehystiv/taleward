import { useLingui } from '@lingui/react/macro';
import { useParams } from '@tanstack/react-router';
import { Maximize, ZoomIn, ZoomOut } from 'lucide-react';
import { useRef, useState } from 'react';
import { iconButton } from '../../components/styles';
import { MapCanvas, type MapCanvasHandle } from './canvas/MapCanvas';
import { useMapDetail } from './canvas/mapDetail';
import type { MapTool } from './canvas/types';

const ZOOM_STEP = 1.25;

export function MapScreen() {
  const { t } = useLingui();
  const { mapId } = useParams({ from: '/campaign/map/$mapId' });
  const detail = useMapDetail(mapId);
  const canvas = useRef<MapCanvasHandle>(null);
  // Tool buttons arrive with the Map Mode toolbar.
  const [tool] = useState<MapTool>('select');

  if (!detail.data) return null;
  return (
    <div className="relative h-[calc(100dvh-12rem)] min-h-96 overflow-hidden bg-surface-deep">
      <MapCanvas
        key={mapId}
        ref={canvas}
        detail={detail.data}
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
        <button type="button" className={iconButton} aria-label={t`Zoom in`} onClick={() => canvas.current?.zoomBy(ZOOM_STEP)}>
          <ZoomIn size={18} />
        </button>
        <button type="button" className={iconButton} aria-label={t`Zoom out`} onClick={() => canvas.current?.zoomBy(1 / ZOOM_STEP)}>
          <ZoomOut size={18} />
        </button>
        <button type="button" className={iconButton} aria-label={t`Fit map to screen`} onClick={() => canvas.current?.fit()}>
          <Maximize size={18} />
        </button>
      </div>
    </div>
  );
}
