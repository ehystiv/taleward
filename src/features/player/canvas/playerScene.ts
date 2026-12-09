import 'pixi.js/unsafe-eval';
import { convertFileSrc } from '@tauri-apps/api/core';
import { Application, Container } from 'pixi.js';
import { Viewport } from 'pixi-viewport';
import type {
  FogMaskData,
  FogOp,
  PlayerMap,
  PlayerPin_Serialize,
  PlayerToken_Serialize,
} from '../../../bindings';
import { readColors, resolveColor, type CanvasColors } from '../../maps/canvas/colors';
import { FogLayer } from '../../maps/canvas/fogLayer';
import { gridSpec } from '../../maps/canvas/grid';
import { GridLayer } from '../../maps/canvas/gridLayer';
import { syncById } from '../../maps/canvas/sync';
import { fileTileSource, TileLayer } from '../../maps/canvas/tiles';
import type { Box } from '../../maps/canvas/types';
import { PinView, TokenView } from '../../maps/canvas/views';
import { fitZoom } from '../../maps/canvas/viewportMath';
import { badgeColors, pinOf, tokenOf } from './adapt';

/** What the React host drives; the PixiJS scene implements it. */
export interface PlayerSceneApi {
  setItems(tokens: readonly PlayerToken_Serialize[], pins: readonly PlayerPin_Serialize[]): void;
  setActiveToken(id: string | null): void;
  setFog(mask: FogMaskData): void;
  applyFog(op: FogOp): void;
  /** Fits this world rectangle on the screen; `null` fits the whole map. */
  showRect(rect: Box | null): void;
  destroy(): void;
}

export type PlayerSceneFactory = (host: HTMLElement, map: PlayerMap) => Promise<PlayerSceneApi>;

/**
 * The shown map, read-only: no pointer plugins, no areas, no selection. It stays hidden until
 * the fog is drawn, so the players never see the map uncovered.
 */
class PlayerScene implements PlayerSceneApi {
  private readonly viewport: Viewport;
  private readonly colors: CanvasColors = readColors(getComputedStyle(document.documentElement));
  private readonly tiles: TileLayer;
  private readonly gridLayer: GridLayer;
  // Black and fully opaque for the players.
  private readonly fog = new FogLayer(0x000000, 1);
  private readonly pinLayer = new Container();
  private readonly tokenLayer = new Container();
  private readonly pinViews = new Map<string, PinView>();
  private readonly tokenViews = new Map<string, TokenView>();
  private readonly cell: number;
  private activeTokenId: string | null = null;
  private target: Box | null = null;
  private seen = { x: NaN, y: NaN, zoom: NaN };

  constructor(
    private readonly app: Application,
    host: HTMLElement,
    private readonly map: PlayerMap,
  ) {
    this.cell = gridSpec(map.grid).size;
    this.viewport = new Viewport({
      screenWidth: host.clientWidth,
      screenHeight: host.clientHeight,
      worldWidth: map.width,
      worldHeight: map.height,
      events: app.renderer.events,
    });
    this.viewport.visible = false;
    app.stage.addChild(this.viewport);
    this.tiles = new TileLayer(map.tiles, fileTileSource(map.tiles));
    this.gridLayer = new GridLayer({ w: map.width, h: map.height });
    this.viewport.addChild(
      this.tiles.container,
      this.gridLayer.graphics,
      this.pinLayer,
      this.tokenLayer,
      this.fog.sprite,
    );
    app.renderer.on('resize', (w, h) => {
      this.viewport.resize(w, h);
      this.showRect(this.target);
    });
    app.ticker.add(() => this.tick());
    this.showRect(null);
  }

  setItems(tokens: readonly PlayerToken_Serialize[], pins: readonly PlayerPin_Serialize[]) {
    const style = getComputedStyle(document.documentElement);
    const colors = new Map(
      [...badgeColors(tokens)].map(([key, css]) => [
        key,
        resolveColor(style, css, this.colors.muted),
      ]),
    );
    syncById(this.pinViews, pins, {
      create: (pin) => {
        const view = new PinView(pinOf(pin), this.colors);
        view.setZoom(this.viewport.scaled);
        this.pinLayer.addChild(view.container);
        return view;
      },
      update: (view, pin) => view.apply(pinOf(pin)),
      destroy: (view) => view.container.destroy({ children: true }),
    });
    syncById(this.tokenViews, tokens, {
      create: (token) => {
        const view = new TokenView(tokenOf(token), this.colors);
        view.setActive(token.id === this.activeTokenId);
        this.tokenLayer.addChild(view.container);
        return view;
      },
      update: (view, token) => {
        view.setConditionColors(colors);
        const image = token.imagePath ? convertFileSrc(token.imagePath) : null;
        view.apply(tokenOf(token), '', image, this.cell);
      },
      destroy: (view) => view.container.destroy({ children: true }),
    });
  }

  setActiveToken(id: string | null) {
    this.activeTokenId = id;
    for (const [tokenId, view] of this.tokenViews) view.setActive(tokenId === id);
  }

  setFog(mask: FogMaskData) {
    this.fog
      .load(mask)
      .then(() => (this.viewport.visible = true))
      .catch(() => {});
  }

  applyFog(op: FogOp) {
    if (op.kind !== 'Reset') this.fog.apply(op);
  }

  showRect(rect: Box | null) {
    this.target = rect;
    const { screenWidth, screenHeight } = this.viewport;
    const box = rect ?? { x: 0, y: 0, w: this.map.width, h: this.map.height };
    this.viewport.setZoom(fitZoom(screenWidth, screenHeight, box.w, box.h), true);
    this.viewport.moveCenter(box.x + box.w / 2, box.y + box.h / 2);
  }

  destroy() {
    this.tiles.destroy();
    this.fog.destroy();
    this.app.destroy(true, { children: true });
  }

  // Camera changes are polled: setZoom does not raise events.
  private tick() {
    const { x, y } = this.viewport.center;
    const zoom = this.viewport.scaled;
    this.fog.flush();
    if (x === this.seen.x && y === this.seen.y && zoom === this.seen.zoom) return;
    const zoomed = zoom !== this.seen.zoom;
    this.seen = { x, y, zoom };
    const b = this.viewport.getVisibleBounds();
    const view: Box = { x: b.x, y: b.y, w: b.width, h: b.height };
    this.tiles.update(view);
    this.gridLayer.update(this.map.grid, view, zoom);
    if (zoomed) for (const pin of this.pinViews.values()) pin.setZoom(zoom);
  }
}

/** Starts PixiJS on the host element; resolves when the renderer is ready. */
export const createPlayerScene: PlayerSceneFactory = async (host, map) => {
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
  return new PlayerScene(app, host, map);
};
