// The map canvas. React owns one host element; the PixiJS scene inside is built once and updated
// in place when `detail` changes (no per-token React renders).
//
// Props: `detail` (from useMapDetail), `tool`, and the callbacks `onSelect(target | null)`,
// `onContextMenu(target, clientPoint)` and `onBackgroundClick(worldPoint)`. Token and pin drops call
// moveToken / movePin, and the camera is saved per map ~500 ms after it stops moving.
// Ref handle (MapCanvasHandle): centerOn, fit, zoomBy, select, screenToWorld, worldToScreen (client coordinates).
import { useLingui } from '@lingui/react/macro';
import { useEffect, useImperativeHandle, useMemo, useRef, type Ref } from 'react';
import { thumbUrl, useAssets } from '../../entities/assets';
import { saveViewport, useMoveObject } from './mapDetail';
import type {
  CameraState,
  MapDetail,
  MapSceneApi,
  MapTarget,
  MapTool,
  SceneCallbacks,
  WorldPoint,
} from './types';

const SAVE_DELAY_MS = 500;

export type MapCanvasHandle = {
  centerOn(x: number, y: number): void;
  fit(): void;
  zoomBy(factor: number): void;
  select(target: MapTarget | null): void;
  screenToWorld(clientX: number, clientY: number): WorldPoint;
  worldToScreen(x: number, y: number): { x: number; y: number };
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
  ref,
  createScene = loadScene,
}: MapCanvasProps) {
  const { t } = useLingui();
  const hostRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<MapSceneApi | null>(null);
  const assets = useAssets();
  const images = useMemo(
    () => new Map((assets.data ?? []).map((a) => [a.id, thumbUrl(a)])),
    [assets.data],
  );
  const move = useMoveObject(detail.map.id);

  // The scene is created once per map; it reads the latest props through this ref.
  const latest = useRef({ detail, images, tool, onSelect, onContextMenu, onBackgroundClick, move });
  useEffect(() => {
    latest.current = { detail, images, tool, onSelect, onContextMenu, onBackgroundClick, move };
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
      void saveViewport(mapId, pending.camera);
      pending = null;
    };
    const callbacks: SceneCallbacks = {
      onSelect: (target) => latest.current.onSelect(target),
      onContextMenu: (target, point) => latest.current.onContextMenu(target, point),
      onBackgroundClick: (point) => latest.current.onBackgroundClick(point),
      onMove: (target, point) => latest.current.move.mutate({ target, point }),
      onCameraChange: (camera) => {
        if (pending) clearTimeout(pending.timer);
        pending = { camera, timer: setTimeout(flush, SAVE_DELAY_MS) };
      },
    };

    createScene(host, { ...latest.current, callbacks })
      .then((created) => {
        if (cancelled) return created.destroy();
        scene = created;
        sceneRef.current = created;
        // Props may have changed while PixiJS was starting.
        created.setDetail(latest.current.detail, latest.current.images);
        created.setTool(latest.current.tool);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      flush();
      sceneRef.current = null;
      scene?.destroy();
    };
  }, [mapId, createScene]);

  useEffect(() => sceneRef.current?.setDetail(detail, images), [detail, images]);
  useEffect(() => sceneRef.current?.setTool(tool), [tool]);

  useImperativeHandle(
    ref,
    () => ({
      centerOn: (x, y) => sceneRef.current?.centerOn(x, y),
      fit: () => sceneRef.current?.fit(),
      zoomBy: (factor) => sceneRef.current?.zoomBy(factor),
      select: (target) => sceneRef.current?.select(target),
      screenToWorld: (cx, cy) => sceneRef.current?.toWorld(cx, cy) ?? { x: cx, y: cy },
      worldToScreen: (x, y) => sceneRef.current?.toScreen(x, y) ?? { x, y },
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
