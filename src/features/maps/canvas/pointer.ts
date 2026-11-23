import { rectBetween } from './rect';
import type { Box, MapTarget, MapTool, WorldPoint } from './types';

/** Pointer travel (px) below which a press still counts as a click. */
const CLICK_SLOP = 4;
/** Two clicks on the same object within this time (ms) are a double click. */
const DOUBLE_CLICK_MS = 400;

/** What the pointer handler needs from the scene. */
export type PointerApi = {
  tool(): MapTool;
  toWorld(clientX: number, clientY: number): WorldPoint;
  hit(p: WorldPoint): MapTarget | null;
  /** Current position of an object, to keep the grab offset while dragging. */
  origin(target: MapTarget): WorldPoint | null;
  preview(target: MapTarget, p: WorldPoint): void;
  drop(target: MapTarget, p: WorldPoint): void;
  /** A token released outside the host: the scene snaps it back and reports the client point. */
  dragOut(target: MapTarget, client: { x: number; y: number }): void;
  setPanEnabled(enabled: boolean): void;
  select(target: MapTarget | null): void;
  background(p: WorldPoint): void;
  context(target: MapTarget, client: { x: number; y: number }): void;
  doubleClick(target: MapTarget): void;
  /** The fixed corner of the selected area when the point is on one of its resize grips. */
  grip(p: WorldPoint): { areaId: string; anchor: WorldPoint } | null;
  /** Shows the rectangle being drawn or resized; null clears it. */
  sketch(rect: Box | null): void;
  drawn(rect: Box): void;
  resized(areaId: string, rect: Box): void;
  /** Fog brush: a stroke starts, grows and ends; `hover` moves the brush cursor (null hides it). */
  fogStart(p: WorldPoint): void;
  fogMove(p: WorldPoint): void;
  fogEnd(): void;
  hover(p: WorldPoint | null): void;
  /** Fog rectangle released. */
  fogRect(rect: Box): void;
};

type Press = {
  target: MapTarget | null;
  drag: boolean;
  startX: number;
  startY: number;
  offset: WorldPoint;
  moved: boolean;
  /** Set while drawing (`areaId` null) or resizing an area: the fixed corner. */
  rect: { from: WorldPoint; areaId: string | null } | null;
  /** A fog brush stroke is being painted. */
  brush: boolean;
};

/**
 * Click, drag and context-menu handling. The press listener is on the capture phase of the host so
 * viewport panning is paused before the viewport sees the same event.
 */
export function attachPointer(host: HTMLElement, api: PointerApi): () => void {
  let press: Press | null = null;
  let lastClick: { id: string; time: number } | null = null;

  const position = (e: PointerEvent, p: Press): WorldPoint => {
    const w = api.toWorld(e.clientX, e.clientY);
    return { x: w.x + p.offset.x, y: w.y + p.offset.y };
  };

  const onMove = (e: PointerEvent) => {
    if (!press) return;
    if (press.brush) return api.fogMove(api.toWorld(e.clientX, e.clientY));
    if (!press.moved && Math.hypot(e.clientX - press.startX, e.clientY - press.startY) < CLICK_SLOP)
      return;
    press.moved = true;
    if (press.drag && press.target) api.preview(press.target, position(e, press));
    if (press.rect) api.sketch(rectBetween(press.rect.from, api.toWorld(e.clientX, e.clientY)));
  };

  const onUp = (e: PointerEvent) => {
    const current = press;
    press = null;
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onUp);
    api.setPanEnabled(true);
    if (current?.brush) return api.fogEnd();
    if (!current || e.type === 'pointercancel') return;
    if (current.rect) api.sketch(null);
    if (current.moved) {
      if (current.drag && current.target) {
        const r = host.getBoundingClientRect();
        const outside =
          current.target.kind === 'token' &&
          (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom);
        if (outside) api.dragOut(current.target, { x: e.clientX, y: e.clientY });
        else api.drop(current.target, position(e, current));
      }
      if (current.rect) {
        const rect = rectBetween(current.rect.from, api.toWorld(e.clientX, e.clientY));
        if (current.rect.areaId) api.resized(current.rect.areaId, rect);
        else if (api.tool() === 'fog-rect') api.fogRect(rect);
        else api.drawn(rect);
      }
    } else if (current.target) {
      api.select(current.target);
      const { id } = current.target;
      if (lastClick?.id === id && e.timeStamp - lastClick.time < DOUBLE_CLICK_MS) {
        lastClick = null;
        api.doubleClick(current.target);
      } else {
        lastClick = { id, time: e.timeStamp };
      }
    } else {
      api.select(null);
      api.background(api.toWorld(e.clientX, e.clientY));
    }
  };

  const onDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    const world = api.toWorld(e.clientX, e.clientY);
    const tool = api.tool();
    const grip = tool === 'select' ? api.grip(world) : null;
    const target = grip
      ? ({ kind: 'area', id: grip.areaId } as const)
      : tool === 'select'
        ? api.hit(world)
        : null;
    const origin = target && !grip && api.origin(target);
    // Text areas are selected but not dragged; a drag that starts on one pans the map.
    const drag = target !== null && target.kind !== 'area';
    const rect = grip
      ? { from: grip.anchor, areaId: grip.areaId }
      : tool === 'area' || tool === 'fog-rect'
        ? { from: world, areaId: null }
        : null;
    press = {
      target,
      drag,
      startX: e.clientX,
      startY: e.clientY,
      offset: origin ? { x: origin.x - world.x, y: origin.y - world.y } : { x: 0, y: 0 },
      moved: false,
      rect,
      brush: tool === 'fog-brush',
    };
    if (press.brush) api.fogStart(world);
    if (drag || rect || press.brush) api.setPanEnabled(false);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const onContext = (e: MouseEvent) => {
    e.preventDefault();
    const target = api.tool() === 'select' ? api.hit(api.toWorld(e.clientX, e.clientY)) : null;
    if (target) api.context(target, { x: e.clientX, y: e.clientY });
  };

  const onHover = (e: PointerEvent) =>
    api.tool() === 'fog-brush' && api.hover(api.toWorld(e.clientX, e.clientY));
  const onLeave = () => api.hover(null);

  host.addEventListener('pointerdown', onDown, true);
  host.addEventListener('pointermove', onHover);
  host.addEventListener('pointerleave', onLeave);
  host.addEventListener('contextmenu', onContext);
  return () => {
    host.removeEventListener('pointerdown', onDown, true);
    host.removeEventListener('pointermove', onHover);
    host.removeEventListener('pointerleave', onLeave);
    host.removeEventListener('contextmenu', onContext);
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onUp);
  };
}
