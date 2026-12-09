// The map canvas. React owns one host element; the PixiJS scene inside is built once and updated
// in place when `detail` changes (no per-token React renders).
//
// Props: `detail` (from useMapDetail), `tool`, and the callbacks `onSelect(target | null)`,
// `onContextMenu(target, clientPoint)`, `onBackgroundClick(worldPoint)`, `onDoubleClick(target)`,
// `onAreaDrawn(rect)` (area tool) and `onAreaResize(id, rect)` (grips of the selected area).
// Optional combat props: `activeTokenId` (gold turn glow), `conditionColors` (condition key to CSS
// color for the badges) and `onDragOut(target, clientPoint)` (a token released outside the canvas;
// it snaps back and no move is saved).
// Token and pin drops call moveToken / movePin (a failed move puts the sprite back), and the camera
// is saved per map ~500 ms after it stops moving.
// Fog: `fogBrush` ({ mode, radius }) drives the 'fog-brush' and 'fog-rect' tools. The mask is
// fetched once and painted into a canvas; ops from the core (useFogChanges) are painted in place, and
// strokes are painted locally at once and sent to the core in per-frame batches.
// Ref handle (MapCanvasHandle): centerOn, fit, zoomBy, select, screenToWorld, worldToScreen (client coordinates), visibleRect.
import { t as translate } from '@lingui/core/macro';
import { useLingui } from '@lingui/react/macro';
import { useEffect, useImperativeHandle, useMemo, useRef, type Ref } from 'react';
import { useQuery } from '@tanstack/react-query';
import { thumbUrl, useAssets } from '../../entities/assets';
import { toast } from '../../../components/toast-store';
import { registerFlusher } from '../../entities/autosave';
import { fogMaskQuery, fogStrokeSink, useFogChanges, useFogRect } from '../api';
import { saveViewport, useMoveObject } from './mapDetail';
import type { FogOp } from '../../../bindings';
import type {
  CameraState,
  MapDetail,
  MapSceneApi,
  Box,
  FogBrush,
  MapTarget,
  MapTool,
  SceneCallbacks,
  WorldPoint,
} from './types';

const SAVE_DELAY_MS = 500;
const NO_COLORS: ReadonlyMap<string, string> = new Map();
const DEFAULT_BRUSH: FogBrush = { mode: 'reveal', radius: 80 };

export type MapCanvasHandle = {
  centerOn(x: number, y: number): void;
  fit(): void;
  zoomBy(factor: number): void;
  select(target: MapTarget | null): void;
  screenToWorld(clientX: number, clientY: number): WorldPoint;
  worldToScreen(x: number, y: number): { x: number; y: number };
  visibleRect(): Box | null;
};

export type SceneFactory = (
  host: HTMLElement,
  options: {
    detail: MapDetail;
    images: ReadonlyMap<string, string>;
    tool: MapTool;
    callbacks: SceneCallbacks;
  },
) => Promise<MapSceneApi>;

// PixiJS is loaded on demand: it stays out of the main bundle and out of jsdom tests.
const loadScene: SceneFactory = async (host, options) =>
  (await import('./scene')).createMapScene(host, options);

export type MapCanvasProps = {
  detail: MapDetail;
  tool: MapTool;
  onSelect(target: MapTarget | null): void;
  onContextMenu(target: MapTarget, clientPoint: { x: number; y: number }): void;
  onBackgroundClick(worldPoint: WorldPoint): void;
  onDoubleClick(target: MapTarget): void;
  onAreaDrawn(rect: Box): void;
  onAreaResize(id: string, rect: Box): void;
  activeTokenId?: string | null;
  conditionColors?: ReadonlyMap<string, string>;
  fogBrush?: FogBrush;
  onDragOut?(target: MapTarget, clientPoint: { x: number; y: number }): void;
  ref?: Ref<MapCanvasHandle>;
  /** Replaces the PixiJS scene in tests. */
  createScene?: SceneFactory;
};

export function MapCanvas({
  detail,
  tool,
  onSelect,
  onContextMenu,
  onBackgroundClick,
  onDoubleClick,
  onAreaDrawn,
  onAreaResize,
  activeTokenId = null,
  conditionColors = NO_COLORS,
  fogBrush = DEFAULT_BRUSH,
  onDragOut,
  ref,
  createScene = loadScene,
}: MapCanvasProps) {
  const { t } = useLingui();
  const hostRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<MapSceneApi | null>(null);
  // Fog ops that arrive before the scene and its mask are ready.
  const early = useRef<FogOp[]>([]);
  const assets = useAssets();
  const images = useMemo(
    () => new Map((assets.data ?? []).map((a) => [a.id, thumbUrl(a)])),
    [assets.data],
  );
  const move = useMoveObject(detail.map.id);
  const fogRect = useFogRect(detail.map.id);
  const fogMask = useQuery(fogMaskQuery(detail.map.id)).data;
  const handlers = {
    onSelect,
    onContextMenu,
    onBackgroundClick,
    onDoubleClick,
    onAreaDrawn,
    onAreaResize,
    onDragOut,
  };

  // The scene is created once per map; it reads the latest props through this ref.
  const latest = useRef({
    detail,
    images,
    tool,
    move,
    handlers,
    activeTokenId,
    conditionColors,
    fogBrush,
    fogMask,
    fogRect,
  });
  useEffect(() => {
    latest.current = {
      detail,
      images,
      tool,
      move,
      handlers,
      activeTokenId,
      conditionColors,
      fogBrush,
      fogMask,
      fogRect,
    };
  });

  const mapId = detail.map.id;
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let cancelled = false;
    let scene: MapSceneApi | null = null;
    let pending: { camera: CameraState; timer: ReturnType<typeof setTimeout> } | null = null;

    const flush = () => {
      if (!pending) return;
      clearTimeout(pending.timer);
      const saved = saveViewport(mapId, pending.camera);
      pending = null;
      return saved;
    };
    const unregister = registerFlusher(flush);
    const callbacks: SceneCallbacks = {
      onSelect: (target) => latest.current.handlers.onSelect(target),
      onContextMenu: (target, point) => latest.current.handlers.onContextMenu(target, point),
      onBackgroundClick: (point) => latest.current.handlers.onBackgroundClick(point),
      onDoubleClick: (target) => latest.current.handlers.onDoubleClick(target),
      onAreaDrawn: (rect) => latest.current.handlers.onAreaDrawn(rect),
      onAreaResize: (id, rect) => latest.current.handlers.onAreaResize(id, rect),
      onDragOut: (target, point) => latest.current.handlers.onDragOut?.(target, point),
      // The refetched detail may equal the stored one, so put the dragged sprite back by hand.
      onMove: (target, point) =>
        latest.current.move.mutate(
          { target, point },
          { onError: () => scene?.setDetail(latest.current.detail, latest.current.images) },
        ),
      fog: {
        ...fogStrokeSink(mapId),
        rect: (rect, mode) => latest.current.fogRect.mutate({ rect, mode }),
      },
      onCameraChange: (camera) => {
        if (pending) clearTimeout(pending.timer);
        pending = { camera, timer: setTimeout(flush, SAVE_DELAY_MS) };
      },
    };

    const { detail, images, tool } = latest.current;
    createScene(host, { detail, images, tool, callbacks })
      .then((created) => {
        if (cancelled) return created.destroy();
        scene = created;
        sceneRef.current = created;
        // Props may have changed while PixiJS was starting.
        created.setDetail(latest.current.detail, latest.current.images);
        created.setTool(latest.current.tool);
        created.setConditionColors(latest.current.conditionColors);
        created.setActiveToken(latest.current.activeTokenId);
        created.setFogBrush(latest.current.fogBrush);
        if (latest.current.fogMask) {
          created.setFogMask(latest.current.fogMask);
          for (const op of early.current.splice(0)) created.applyFog(op);
        }
      })
      .catch((error: unknown) => {
        console.error('Could not start the map canvas', error);
        if (!cancelled) toast.error(translate`The map could not be displayed.`);
      });
    return () => {
      cancelled = true;
      early.current = [];
      unregister();
      void flush();
      sceneRef.current = null;
      scene?.destroy();
    };
  }, [mapId, createScene]);

  useEffect(() => sceneRef.current?.setDetail(detail, images), [detail, images]);
  useEffect(() => sceneRef.current?.setTool(tool), [tool]);
  useEffect(() => sceneRef.current?.setConditionColors(conditionColors), [conditionColors]);
  useEffect(() => sceneRef.current?.setActiveToken(activeTokenId), [activeTokenId]);
  useEffect(() => sceneRef.current?.setFogBrush(fogBrush), [fogBrush]);
  useEffect(() => {
    const scene = sceneRef.current;
    if (!fogMask || !scene) return;
    scene.setFogMask(fogMask);
    for (const op of early.current.splice(0)) scene.applyFog(op);
  }, [fogMask]);
  useFogChanges(mapId, (op) =>
    sceneRef.current && latest.current.fogMask
      ? sceneRef.current.applyFog(op)
      : early.current.push(op),
  );

  useImperativeHandle(
    ref,
    () => ({
      centerOn: (x, y) => sceneRef.current?.centerOn(x, y),
      fit: () => sceneRef.current?.fit(),
      zoomBy: (factor) => sceneRef.current?.zoomBy(factor),
      select: (target) => sceneRef.current?.select(target),
      screenToWorld: (cx, cy) => sceneRef.current?.toWorld(cx, cy) ?? { x: cx, y: cy },
      worldToScreen: (x, y) => sceneRef.current?.toScreen(x, y) ?? { x, y },
      visibleRect: () => sceneRef.current?.visibleRect() ?? null,
    }),
    [],
  );

  return (
    <div
      ref={hostRef}
      role="application"
      aria-label={t`Map`}
      className="size-full touch-none overflow-hidden"
    />
  );
}
