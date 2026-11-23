import { Sprite, Texture } from 'pixi.js';
import type { FogMaskData } from '../../../bindings';
import { drawFogOp, maskToCovered, type FogSurface, type PaintableFogOp } from './fogDraw';

/** The GM sees fog through this opacity; the Player Window passes 1. */
export const GM_FOG_ALPHA = 0.8;

function canvasSurface(ctx: CanvasRenderingContext2D): FogSurface {
  // Covered pixels are opaque white (tinted by the sprite); revealing erases them.
  const mode = (cover: boolean) => {
    ctx.globalCompositeOperation = cover ? 'source-over' : 'destination-out';
    ctx.fillStyle = ctx.strokeStyle = '#fff';
    ctx.lineCap = 'round';
  };
  return {
    fill: (cover) => {
      mode(cover);
      ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    },
    rect: (x, y, w, h, cover) => {
      mode(cover);
      ctx.fillRect(x, y, w, h);
    },
    circle: (x, y, r, cover) => {
      mode(cover);
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    },
    line: (x1, y1, x2, y2, width, cover) => {
      mode(cover);
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    },
  };
}

/**
 * The fog mask as one offscreen canvas at mask scale (at most 2048 px), shown by a sprite stretched
 * over the map. Ops are painted into the canvas and the texture is re-uploaded once per frame.
 */
export class FogLayer {
  readonly sprite = new Sprite();
  private readonly canvas = document.createElement('canvas');
  private readonly ctx = this.canvas.getContext('2d', { willReadFrequently: false });
  private texture: Texture | null = null;
  private scale = 1;
  private loaded = false;
  private dirty = false;
  // Ops that arrive while the mask is decoding are replayed in order afterwards.
  private waiting: PaintableFogOp[] = [];

  constructor(tint: number, alpha = GM_FOG_ALPHA) {
    this.sprite.tint = tint;
    this.sprite.alpha = alpha;
    this.sprite.visible = false;
  }

  /** Replaces the whole mask; used for the first load and after undo or redo. */
  async load(mask: FogMaskData) {
    this.loaded = false;
    const { ctx, canvas } = this;
    if (!ctx) return;
    const image = new Image();
    image.src = `data:image/png;base64,${mask.pngBase64}`;
    await image.decode();
    canvas.width = mask.width;
    canvas.height = mask.height;
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(image, 0, 0);
    const pixels = ctx.getImageData(0, 0, mask.width, mask.height);
    maskToCovered(pixels.data);
    ctx.putImageData(pixels, 0, 0);

    this.scale = mask.scale;
    if (!this.texture) {
      this.texture = Texture.from(canvas);
      this.sprite.texture = this.texture;
    } else {
      this.texture.source.resize(mask.width, mask.height);
    }
    this.sprite.width = mask.width / mask.scale;
    this.sprite.height = mask.height / mask.scale;
    this.sprite.visible = true;
    this.loaded = true;
    this.dirty = true;
    this.waiting.splice(0).forEach((op) => this.apply(op));
  }

  apply(op: PaintableFogOp) {
    if (!this.loaded || !this.ctx) {
      this.waiting.push(op);
      return;
    }
    drawFogOp(canvasSurface(this.ctx), op, this.scale);
    this.dirty = true;
  }

  /** Uploads the canvas to the GPU when it changed; called once per frame. */
  flush() {
    if (!this.dirty) return;
    this.dirty = false;
    this.texture?.source.update();
  }

  destroy() {
    this.texture?.destroy(true);
  }
}
