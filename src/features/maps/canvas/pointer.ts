import type { MapTarget, MapTool, WorldPoint } from './types';

/** Pointer travel (px) below which a press still counts as a click. */
const CLICK_SLOP = 4;

/** What the pointer handler needs from the scene. */
export type PointerApi = {
  tool(): MapTool;
  toWorld(clientX: number, clientY: number): WorldPoint;
  hit(p: WorldPoint): MapTarget | null;
  /** Current position of an object, to keep the grab offset while dragging. */
  origin(target: MapTarget): WorldPoint | null;
  preview(target: MapTarget, p: WorldPoint): void;
  drop(target: MapTarget, p: WorldPoint): void;
  setPanEnabled(enabled: boolean): void;
  select(target: MapTarget | null): void;
  background(p: WorldPoint): void;
  context(target: MapTarget, client: { x: number; y: number }): void;
};

type Press = {
  target: MapTarget | null;
  drag: boolean;
  startX: number;
  startY: number;
  offset: WorldPoint;
  moved: boolean;
};

/**
 * Click, drag and context-menu handling. The press listener is on the capture phase of the host so
 * viewport panning is paused before the viewport sees the same event.
 */
export function attachPointer(host: HTMLElement, api: PointerApi): () => void {
  let press: Press | null = null;

  const position = (e: PointerEvent, p: Press): WorldPoint => {
    const w = api.toWorld(e.clientX, e.clientY);
    return { x: w.x + p.offset.x, y: w.y + p.offset.y };
  };

  const onMove = (e: PointerEvent) => {
    if (!press) return;
    if (!press.moved && Math.hypot(e.clientX - press.startX, e.clientY - press.startY) < CLICK_SLOP)
      return;
    press.moved = true;
    if (press.drag && press.target) api.preview(press.target, position(e, press));
  };

  const onUp = (e: PointerEvent) => {
    const current = press;
    press = null;
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onUp);
    api.setPanEnabled(true);
    if (!current || e.type === 'pointercancel') return;
    if (current.moved) {
      if (current.drag && current.target) api.drop(current.target, position(e, current));
    } else if (current.target) {
      api.select(current.target);
    } else {
      api.select(null);
      api.background(api.toWorld(e.clientX, e.clientY));
    }
  };

  const onDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    const world = api.toWorld(e.clientX, e.clientY);
    const target = api.tool() === 'select' ? api.hit(world) : null;
    const origin = target && api.origin(target);
    // Text areas are selected but not dragged; a drag that starts on one pans the map.
    const drag = target !== null && target.kind !== 'area';
    press = {
      target,
      drag,
      startX: e.clientX,
      startY: e.clientY,
      offset: origin ? { x: origin.x - world.x, y: origin.y - world.y } : { x: 0, y: 0 },
      moved: false,
    };
    if (drag) api.setPanEnabled(false);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const onContext = (e: MouseEvent) => {
    e.preventDefault();
    const target = api.tool() === 'select' ? api.hit(api.toWorld(e.clientX, e.clientY)) : null;
    if (target) api.context(target, { x: e.clientX, y: e.clientY });
  };

  host.addEventListener('pointerdown', onDown, true);
  host.addEventListener('contextmenu', onContext);
  return () => {
    host.removeEventListener('pointerdown', onDown, true);
    host.removeEventListener('contextmenu', onContext);
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onUp);
  };
}
