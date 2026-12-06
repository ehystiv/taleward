import 'pixi.js/unsafe-eval';
import { Application, Container, Graphics } from 'pixi.js';
import { Viewport } from 'pixi-viewport';
import { FogLayer } from './fogLayer';
import type { FogMaskData, FogOp } from '../../../bindings';
import { FogStrokeSession } from './fogStroke';
import { readColors, resolveColor, type CanvasColors } from './colors';
import { cellCenter, gridSpec } from './grid';
import { GridLayer } from './gridLayer';
import { hitTest, type Hittable } from './hit';
import { attachPointer } from './pointer';
import { cornersOf, gripAnchor } from './rect';
import { syncById } from './sync';
import { fileTileSource, TileLayer, type TileSource } from './tiles';
import type {
  Box,
  EntitySummary,
  FogBrush,
  MapDetail,
  MapSceneApi,
  MapTarget,
  MapTool,
  SceneCallbacks,
  WorldPoint,
} from './types';
import { AreaView, PinView, TokenView } from './views';
import { clampZoom, fitZoom, MAX_ZOOM, MIN_ZOOM, restoreCamera } from './viewportMath';

/** Half the side of an area's resize grip, in screen pixels. */
const GRIP_PX = 5;
/** Dashes around the brush cursor circle. */
const CURSOR_DASHES = 28;

export type SceneOptions = {
  detail: MapDetail;
  images: ReadonlyMap<string, string>;
  tool: MapTool;
  callbacks: SceneCallbacks;
  /** Defaults to the tiles cut by the core. */
  tileSource?: TileSource;
};

/**
 * The map as a PixiJS scene. React owns only the host element; every change arrives through the
 * methods below and updates sprites in place, so there is no React render per token.
 */
class MapScene implements MapSceneApi {
  private readonly viewport: Viewport;
  private readonly colors: CanvasColors = readColors(getComputedStyle(document.documentElement));
  private tiles: TileLayer;
  private tilesKey = '';
  private readonly gridLayer: GridLayer;
  private readonly areaViews = new Map<string, AreaView>();
  private readonly pinViews = new Map<string, PinView>();
  private readonly tokenViews = new Map<string, TokenView>();
  private readonly areaLayer = new Container();
  private readonly pinLayer = new Container();
  private readonly tokenLayer = new Container();
  private readonly overlay = new Graphics();
  private readonly cursor = new Graphics();
  private readonly fog: FogLayer;
  private readonly detachPointer: () => void;
  private detail: MapDetail;
  private tool: MapTool;
  private selection: MapTarget | null = null;
  private activeTokenId: string | null = null;
  private conditionColors: ReadonlyMap<string, number> = new Map();
  private sketched: Box | null = null;
  private brush: FogBrush = { mode: 'reveal', radius: 80 };
  private brushAt: WorldPoint | null = null;
  private stroke: { session: FogStrokeSession; last: WorldPoint } | null = null;
  private seen = { x: NaN, y: NaN, zoom: NaN };
  private dirty = true;
  private ready = false;

  constructor(
    private readonly app: Application,
    private readonly host: HTMLElement,
    private readonly options: SceneOptions,
  ) {
    const { map } = options.detail;
    this.detail = options.detail;
    this.tool = options.tool;
    this.viewport = new Viewport({
      screenWidth: host.clientWidth,
      screenHeight: host.clientHeight,
      worldWidth: map.width,
      worldHeight: map.height,
      events: app.renderer.events,
      disableOnContextMenu: true,
    });
    this.viewport
      .drag({ mouseButtons: 'left' })
      .pinch()
      .wheel()
      .clampZoom({ minScale: MIN_ZOOM, maxScale: MAX_ZOOM });
    app.stage.addChild(this.viewport);

    this.tiles = new TileLayer(
      options.detail.tiles,
      options.tileSource ?? fileTileSource(options.detail.tiles),
    );
    this.fog = new FogLayer(this.colors.deep);
    this.gridLayer = new GridLayer({ w: map.width, h: map.height });
    this.viewport.addChild(
      this.tiles.container,
      this.gridLayer.graphics,
      this.areaLayer,
      this.pinLayer,
      this.tokenLayer,
      this.fog.sprite,
      this.cursor,
      this.overlay,
    );

    app.renderer.on('resize', (w, h) => {
      this.viewport.resize(w, h);
      this.dirty = true;
    });
    app.ticker.add(() => this.tick());
    this.detachPointer = attachPointer(host, this.pointerApi());

    this.setDetail(options.detail, options.images);
    this.placeCamera();
    this.ready = true;
    this.setTool(options.tool);
  }

  setDetail(detail: MapDetail, images: ReadonlyMap<string, string>) {
    this.detail = detail;
    const cell = gridSpec(detail.map.grid).size;
    const entities = new Map<string, EntitySummary>(detail.entities.map((e) => [e.id, e]));

    syncById(this.areaViews, detail.areas, {
      create: (area) => {
        const view = new AreaView(area, this.colors);
        this.areaLayer.addChild(view.container);
        return view;
      },
      update: (view, area) => view.apply(area),
      destroy: (view) => view.container.destroy(),
    });
    syncById(this.pinViews, detail.pins, {
      create: (pin) => {
        const view = new PinView(pin, this.colors);
        view.setZoom(this.viewport.scaled);
        this.pinLayer.addChild(view.container);
        return view;
      },
      update: (view, pin) => view.apply(pin),
      destroy: (view) => view.container.destroy({ children: true }),
    });
    syncById(this.tokenViews, detail.tokens, {
      create: (token) => {
        const view = new TokenView(token, this.colors);
        view.setActive(token.id === this.activeTokenId);
        view.setConditionColors(this.conditionColors);
        this.tokenLayer.addChild(view.container);
        return view;
      },
      update: (view, token) => {
        const entity = token.entityId ? entities.get(token.entityId) : undefined;
        const image = entity?.imageAssetId ? (images.get(entity.imageAssetId) ?? null) : null;
        view.apply(token, entity?.name ?? '', image, cell);
      },
      destroy: (view) => view.container.destroy({ children: true }),
    });
    this.dirty = true;
    this.drawSelection();
  }

  setTool(tool: MapTool) {
    this.tool = tool;
    this.host.style.cursor =
      tool === 'select' || tool === 'pan' ? '' : tool === 'fog-brush' ? 'none' : 'crosshair';
    if (tool !== 'fog-brush') this.brushAt = null;
    this.drawCursor();
  }

  setFogBrush(brush: FogBrush) {
    this.brush = brush;
    this.drawCursor();
  }

  setFogMask(mask: FogMaskData) {
    void this.fog.load(mask).catch(() => {});
  }

  applyFog(op: FogOp) {
    if (op.kind !== 'Reset') this.fog.apply(op);
  }

  setActiveToken(id: string | null) {
    this.activeTokenId = id;
    for (const [tokenId, view] of this.tokenViews) view.setActive(tokenId === id);
  }

  setConditionColors(colors: ReadonlyMap<string, string>) {
    const style = getComputedStyle(document.documentElement);
    this.conditionColors = new Map(
      [...colors].map(([key, css]) => [key, resolveColor(style, css, this.colors.muted)]),
    );
    for (const view of this.tokenViews.values()) view.setConditionColors(this.conditionColors);
  }

  select(target: MapTarget | null) {
    this.selection = target;
    this.drawSelection();
  }

  centerOn(x: number, y: number) {
    this.viewport.moveCenter(x, y);
  }

  fit() {
    const { map } = this.detail;
    this.viewport.setZoom(
      fitZoom(this.viewport.screenWidth, this.viewport.screenHeight, map.width, map.height),
      true,
    );
    this.viewport.moveCenter(map.width / 2, map.height / 2);
  }

  zoomBy(factor: number) {
    this.viewport.setZoom(clampZoom(this.viewport.scaled * factor), true);
  }

  toWorld(clientX: number, clientY: number): WorldPoint {
    const rect = this.app.canvas.getBoundingClientRect();
    const p = this.viewport.toWorld(clientX - rect.left, clientY - rect.top);
    return { x: p.x, y: p.y };
  }

  toScreen(x: number, y: number) {
    const rect = this.app.canvas.getBoundingClientRect();
    const p = this.viewport.toScreen(x, y);
    return { x: p.x + rect.left, y: p.y + rect.top };
  }

  visibleRect(): Box {
    const b = this.viewport.getVisibleBounds();
    return { x: b.x, y: b.y, w: b.width, h: b.height };
  }

  destroy() {
    this.detachPointer();
    this.tiles.destroy();
    this.fog.destroy();
    this.app.destroy(true, { children: true });
  }

  private camera() {
    return { x: this.viewport.center.x, y: this.viewport.center.y, zoom: this.viewport.scaled };
  }

  private placeCamera() {
    const saved = restoreCamera(this.detail.map.viewport);
    if (!saved) return this.fit();
    this.viewport.setZoom(saved.zoom, true);
    this.viewport.moveCenter(saved.x, saved.y);
  }

  // Camera changes are polled: setZoom and plugins do not all raise events.
  private tick() {
    this.stroke?.session.flush();
    this.fog.flush();
    const camera = this.camera();
    const moved =
      camera.x !== this.seen.x || camera.y !== this.seen.y || camera.zoom !== this.seen.zoom;
    if (!moved && !this.dirty) return;
    const zoomed = camera.zoom !== this.seen.zoom;
    this.seen = camera;
    this.dirty = false;
    if (moved && this.ready) this.options.callbacks.onCameraChange(camera);
    const b = this.viewport.getVisibleBounds();
    const view: Box = { x: b.x, y: b.y, w: b.width, h: b.height };
    const zoom = camera.zoom;
    const { map, tiles } = this.detail;

    const key = `${tiles.dir}|${tiles.size}|${tiles.cols}|${tiles.rows}`;
    if (key !== this.tilesKey) {
      if (this.tilesKey) this.replaceTiles();
      this.tilesKey = key;
    }
    this.tiles.update(view);
    this.gridLayer.update(map.grid, view, zoom);
    if (zoomed) {
      for (const pin of this.pinViews.values()) pin.setZoom(zoom);
      this.drawSelection();
      this.drawCursor();
    }
  }

  private replaceTiles() {
    this.tiles.destroy();
    this.tiles = new TileLayer(
      this.detail.tiles,
      this.options.tileSource ?? fileTileSource(this.detail.tiles),
    );
    this.viewport.addChildAt(this.tiles.container, 0);
  }

  private hittables(): Hittable[] {
    return [
      ...[...this.areaViews.values()].map((v) => v.hittable()),
      ...[...this.pinViews.values()].map((v) => v.hittable()),
      ...[...this.tokenViews.values()].map((v) => v.hittable()),
    ];
  }

  private movable(target: MapTarget) {
    if (target.kind === 'token') return this.tokenViews.get(target.id);
    if (target.kind === 'pin') return this.pinViews.get(target.id);
    return undefined;
  }

  private drawSelection() {
    this.overlay.clear();
    const pad = 4 / this.viewport.scaled;
    const px = 1 / this.viewport.scaled;
    const hit =
      this.selection &&
      this.hittables().find((h) => h.kind === this.selection?.kind && h.id === this.selection.id);
    if (hit) {
      if (hit.shape === 'circle') this.overlay.circle(hit.x, hit.y, hit.r + pad);
      else this.overlay.rect(hit.x - pad, hit.y - pad, hit.w + pad * 2, hit.h + pad * 2);
      this.overlay.stroke({ width: 2 * px, color: this.colors.selection });
      if (hit.shape === 'rect') {
        for (const c of cornersOf(hit))
          this.overlay.rect(
            c.x - GRIP_PX * px,
            c.y - GRIP_PX * px,
            GRIP_PX * 2 * px,
            GRIP_PX * 2 * px,
          );
        this.overlay.fill(this.colors.selection);
      }
    }
    if (this.sketched) {
      const { x, y, w, h } = this.sketched;
      this.overlay.rect(x, y, w, h).stroke({ width: 2 * px, color: this.colors.area });
    }
  }

  // A dashed circle of the brush radius; Pixi has no dashed strokes, so it is drawn as short arcs.
  private drawCursor() {
    this.cursor.clear();
    const at = this.brushAt;
    if (!at || this.tool !== 'fog-brush') return;
    const px = 1 / this.viewport.scaled;
    const step = (Math.PI * 2) / CURSOR_DASHES;
    for (let i = 0; i < CURSOR_DASHES; i++) {
      const from = i * step;
      this.cursor
        .moveTo(
          at.x + Math.cos(from) * this.brush.radius,
          at.y + Math.sin(from) * this.brush.radius,
        )
        .arc(at.x, at.y, this.brush.radius, from, from + step * 0.6);
    }
    this.cursor.stroke({ width: 2 * px, color: this.colors.selection });
    this.cursor.circle(at.x, at.y, 3 * px).fill(this.colors.selection);
  }

  private hoverAt(p: WorldPoint | null) {
    this.brushAt = p;
    this.drawCursor();
  }

  private paintStroke(points: WorldPoint[]) {
    this.fog.apply({ kind: 'Stroke', data: { points, ...this.brush } });
  }

  private grip(p: WorldPoint) {
    const area =
      this.selection?.kind === 'area' ? this.areaViews.get(this.selection.id) : undefined;
    const anchor = area && gripAnchor(area.box(), p, (GRIP_PX * 2) / this.viewport.scaled);
    return area && anchor ? { areaId: area.area.id, anchor } : null;
  }

  /** Tokens snap to the grid cell center, pins and links move freely. */
  private snapped(target: MapTarget, p: WorldPoint): WorldPoint {
    return target.kind === 'token' ? cellCenter(gridSpec(this.detail.map.grid), p) : p;
  }

  private pointerApi() {
    return {
      tool: () => this.tool,
      toWorld: (x: number, y: number) => this.toWorld(x, y),
      hit: (p: WorldPoint) => hitTest(this.hittables(), p),
      origin: (t: MapTarget) => this.movable(t)?.container.position ?? null,
      preview: (t: MapTarget, p: WorldPoint) => {
        const at = this.snapped(t, p);
        this.movable(t)?.moveTo(at.x, at.y);
        this.select(t);
      },
      dragOut: (t: MapTarget, client: { x: number; y: number }) => {
        const view = this.tokenViews.get(t.id);
        if (view) view.moveTo(view.token.x, view.token.y);
        this.drawSelection();
        this.options.callbacks.onDragOut(t, client);
      },
      drop: (t: MapTarget, p: WorldPoint) => this.options.callbacks.onMove(t, this.snapped(t, p)),
      setPanEnabled: (on: boolean) =>
        on ? this.viewport.plugins.resume('drag') : this.viewport.plugins.pause('drag'),
      select: (t: MapTarget | null) => {
        this.select(t);
        this.options.callbacks.onSelect(t);
      },
      background: (p: WorldPoint) => this.options.callbacks.onBackgroundClick(p),
      context: (t: MapTarget, point: { x: number; y: number }) =>
        this.options.callbacks.onContextMenu(t, point),
      doubleClick: (t: MapTarget) => this.options.callbacks.onDoubleClick(t),
      grip: (p: WorldPoint) => this.grip(p),
      sketch: (rect: Box | null) => {
        this.sketched = rect;
        this.drawSelection();
      },
      fogStart: (p: WorldPoint) => {
        const { mode, radius } = this.brush;
        this.stroke = {
          session: new FogStrokeSession(this.options.callbacks.fog, mode, radius),
          last: p,
        };
        this.stroke.session.add(p);
        this.paintStroke([p]);
      },
      fogMove: (p: WorldPoint) => {
        const stroke = this.stroke;
        if (!stroke) return;
        // Sub-pixel jitter adds points without changing the stroke.
        if (Math.hypot(p.x - stroke.last.x, p.y - stroke.last.y) < this.brush.radius / 10) return;
        this.paintStroke([stroke.last, p]);
        stroke.session.add(p);
        stroke.last = p;
      },
      fogEnd: () => {
        this.stroke?.session.end();
        this.stroke = null;
      },
      hover: (p: WorldPoint | null) => this.hoverAt(p),
      fogRect: (rect: Box) => this.options.callbacks.fog.rect(rect, this.brush.mode),
      drawn: (rect: Box) => this.options.callbacks.onAreaDrawn(rect),
      resized: (id: string, rect: Box) => this.options.callbacks.onAreaResize(id, rect),
    };
  }
}

/** Starts PixiJS on the host element; resolves when the renderer is ready. */
export async function createMapScene(
  host: HTMLElement,
  options: SceneOptions,
): Promise<MapSceneApi> {
  const app = new Application();
  await app.init({
    preference: 'webgl',
    resizeTo: host,
    backgroundAlpha: 0,
    antialias: true,
    autoDensity: true,
    resolution: window.devicePixelRatio || 1,
  });
  host.appendChild(app.canvas);
  return new MapScene(app, host, options);
}
