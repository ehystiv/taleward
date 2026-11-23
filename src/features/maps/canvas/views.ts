import { Assets, Container, Graphics, Sprite, Text, type Texture } from 'pixi.js';
import type { CanvasColors } from './colors';
import type { Hittable } from './hit';
import { iconTexture } from './icons';
import { StatusOverlay } from './StatusOverlay';
import { isDefeated } from './tokenStatus';
import type { Area, Pin, Token } from './types';
import { dashedRectSegments } from './viewportMath';

const HIDDEN_ALPHA = 0.4;
const DEFEATED_ALPHA = 0.45;
const DEFEATED_TINT = 0x777777;

/** A token: a circle of `size` cells with an alignment ring, the entity image or an initial. */
export class TokenView {
  readonly container = new Container();
  token: Token;
  private diameter = 0;
  private readonly base = new Graphics();
  private readonly face = new Sprite();
  private readonly faceMask = new Graphics();
  private readonly ring = new Graphics();
  private readonly initial = new Text({
    text: '',
    style: { fontFamily: 'Cinzel, serif', fontWeight: '700' },
  });
  private readonly status: StatusOverlay;
  private active = false;
  private conditionColors: ReadonlyMap<string, number> = new Map();
  private imageUrl: string | null = null;

  constructor(
    token: Token,
    private colors: CanvasColors,
  ) {
    this.token = token;
    this.status = new StatusOverlay(colors);
    this.face.anchor.set(0.5);
    this.face.visible = false;
    this.face.mask = this.faceMask;
    this.initial.anchor.set(0.5);
    this.initial.resolution = 2;
    this.container.addChild(
      this.base,
      this.face,
      this.faceMask,
      this.ring,
      this.initial,
      this.status.container,
    );
  }

  apply(token: Token, name: string, imageUrl: string | null, cell: number) {
    this.token = token;
    this.diameter = token.size * cell;
    const r = this.diameter / 2;
    const ring = Math.max(3, this.diameter * 0.07);
    this.container.position.set(token.x ?? 0, token.y ?? 0);
    const defeated = isDefeated(token);
    this.container.alpha = token.hidden ? HIDDEN_ALPHA : defeated ? DEFEATED_ALPHA : 1;
    this.face.tint = defeated ? DEFEATED_TINT : 0xffffff;
    this.base.clear().circle(0, 0, r).fill(this.colors.inset);
    this.faceMask.clear().circle(0, 0, r).fill(0xffffff);
    this.ring
      .clear()
      .circle(0, 0, r - ring / 2)
      .stroke({
        width: ring,
        color: defeated ? this.colors.muted : this.colors.alignment[token.alignment],
      });
    this.initial.text = (token.label ?? name).trim().charAt(0).toUpperCase();
    this.initial.style.fontSize = this.diameter * 0.45;
    this.initial.style.fill = this.colors.text;
    this.setImage(imageUrl);
    this.drawStatus();
  }

  setActive(active: boolean) {
    this.active = active;
    this.drawStatus();
  }

  setConditionColors(colors: ReadonlyMap<string, number>) {
    this.conditionColors = colors;
    this.drawStatus();
  }

  private drawStatus() {
    if (!this.diameter) return; // not applied yet
    this.status.update(this.token, this.diameter, this.active, this.conditionColors);
  }

  /** Dragging moves the view only; the core confirms with a delta. */
  moveTo(x: number, y: number) {
    this.container.position.set(x, y);
  }

  hittable(): Hittable {
    const { x, y } = this.container.position;
    return { kind: 'token', id: this.token.id, shape: 'circle', x, y, r: this.diameter / 2 };
  }

  private setImage(url: string | null) {
    if (url === this.imageUrl) return this.fitFace();
    this.imageUrl = url;
    this.face.visible = false;
    this.initial.visible = true;
    if (!url) return;
    Assets.load<Texture>(url)
      .then((texture) => {
        if (this.imageUrl !== url || this.container.destroyed) return;
        this.face.texture = texture;
        this.fitFace();
      })
      .catch(() => {});
  }

  private fitFace() {
    const { width, height } = this.face.texture;
    if (!this.imageUrl || width <= 1) return;
    this.face.scale.set(this.diameter / Math.min(width, height));
    this.face.visible = true;
    this.initial.visible = false;
  }
}

const PIN_HEAD = 13;
const PIN_LIFT = 20;
const LINK_HALF = 15;
const DEFAULT_LINK_ICON = 'door';

/** A pin or map link; keeps its size on screen, so `setZoom` runs on every zoom change. */
export class PinView {
  readonly container = new Container();
  pin: Pin;
  private zoom = 1;
  private readonly marker = new Graphics();
  private readonly icon = new Sprite();
  private iconSlug: string | null = null;

  constructor(
    pin: Pin,
    private colors: CanvasColors,
  ) {
    this.pin = pin;
    this.icon.anchor.set(0.5);
    this.container.addChild(this.marker, this.icon);
  }

  apply(pin: Pin) {
    this.pin = pin;
    const isLink = pin.kind === 'link';
    const color = this.colors.box[pin.color];
    this.container.position.set(pin.x ?? 0, pin.y ?? 0);
    this.container.alpha = pin.hidden ? HIDDEN_ALPHA : 1;
    this.marker.clear();
    if (isLink) {
      this.marker.roundRect(-LINK_HALF, -LINK_HALF, LINK_HALF * 2, LINK_HALF * 2, 8);
    } else {
      this.marker.circle(0, -PIN_LIFT, PIN_HEAD).poly([-8, -PIN_LIFT + 9, 8, -PIN_LIFT + 9, 0, 0]);
    }
    this.marker.fill(color).stroke({ width: 2, color: this.colors.deep });
    this.icon.position.set(0, isLink ? 0 : -PIN_LIFT);
    this.icon.tint = this.colors.deep;
    this.setIcon(pin.icon ?? (isLink ? DEFAULT_LINK_ICON : null), isLink ? 20 : 16);
    this.applyScale();
  }

  setZoom(zoom: number) {
    this.zoom = zoom;
    this.applyScale();
  }

  moveTo(x: number, y: number) {
    this.container.position.set(x, y);
  }

  hittable(): Hittable {
    const s = this.scale();
    const isLink = this.pin.kind === 'link';
    const { x, y } = this.container.position;
    return {
      kind: 'pin',
      id: this.pin.id,
      shape: 'circle',
      x,
      y: isLink ? y : y - PIN_LIFT * s,
      r: (isLink ? LINK_HALF : PIN_HEAD + 2) * s,
    };
  }

  private scale() {
    return (this.pin.scale ?? 1) / this.zoom;
  }

  private applyScale() {
    this.container.scale.set(this.scale());
  }

  private setIcon(slug: string | null, size: number) {
    this.icon.width = this.icon.height = size;
    if (slug === this.iconSlug) return;
    this.iconSlug = slug;
    this.icon.visible = false;
    if (!slug) return;
    void iconTexture(slug).then((texture) => {
      if (!texture || this.iconSlug !== slug || this.container.destroyed) return;
      this.icon.texture = texture;
      this.icon.width = this.icon.height = size;
      this.icon.visible = true;
    });
  }
}

const DASH = 12;

/** A text area: a dashed rectangle with a light fill. */
export class AreaView {
  readonly container = new Graphics();
  area: Area;

  constructor(
    area: Area,
    private colors: CanvasColors,
  ) {
    this.area = area;
  }

  apply(area: Area) {
    this.area = area;
    const box = this.box();
    this.container
      .clear()
      .rect(box.x, box.y, box.w, box.h)
      .fill({ color: this.colors.area, alpha: 0.08 });
    const segments = dashedRectSegments(box, DASH, DASH / 2);
    for (let i = 0; i < segments.length; i += 4) {
      this.container
        .moveTo(segments[i] ?? 0, segments[i + 1] ?? 0)
        .lineTo(segments[i + 2] ?? 0, segments[i + 3] ?? 0);
    }
    this.container.stroke({ width: 1, color: this.colors.area, alpha: 0.9, pixelLine: true });
  }

  box() {
    const { x, y, w, h } = this.area.rect;
    return { x: x ?? 0, y: y ?? 0, w: w ?? 0, h: h ?? 0 };
  }

  hittable(): Hittable {
    return { kind: 'area', id: this.area.id, shape: 'rect', ...this.box() };
  }
}
