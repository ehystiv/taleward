import { Sprite, Texture } from 'pixi.js';
import type { FogMaskData, FogOp } from '../../../bindings';

/**
 * The fog as a black sprite whose alpha is the core's mask (opaque for the players). The mask
 * lives on an offscreen canvas; the core's operations are painted onto it as they arrive.
 */
export class FogLayer {
  readonly sprite = new Sprite();
  private ctx: CanvasRenderingContext2D | null = null;
  private scale = 1;
  private texture: Texture | null = null;
  // Operations wait for the mask to finish loading, so none is lost or applied out of order.
  private queue: Promise<void> = Promise.resolve();

  /** Resolves once the mask is drawn; rejects when it cannot be, so the caller keeps the map hidden. */
  setMask(mask: FogMaskData) {
    const loaded = this.queue.then(() => this.load(mask));
    this.queue = loaded.catch(() => {});
    return loaded;
  }

  apply(op: FogOp) {
    this.queue = this.queue.then(() => this.paint(op));
  }

  destroy() {
    this.sprite.destroy();
    this.texture?.destroy(true);
  }

  private async load(mask: FogMaskData) {
    const image = new Image();
    image.src = `data:image/png;base64,${mask.pngBase64}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = mask.width;
    canvas.height = mask.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('no 2d canvas');
    ctx.drawImage(image, 0, 0);
    // The PNG is grayscale (255 = covered): turn it into black with that alpha.
    const pixels = ctx.getImageData(0, 0, mask.width, mask.height);
    for (let i = 0; i < pixels.data.length; i += 4) {
      pixels.data[i + 3] = pixels.data[i] ?? 0;
      pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = 0;
    }
    ctx.putImageData(pixels, 0, 0);
    this.ctx = ctx;
    this.scale = mask.scale;
    this.texture?.destroy(true);
    this.texture = Texture.from(canvas);
    this.sprite.texture = this.texture;
    this.sprite.scale.set(1 / mask.scale);
  }

  private paint(op: FogOp) {
    const ctx = this.ctx;
    if (!ctx || op.kind === 'Reset') return;
    const s = this.scale;
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = ctx.strokeStyle = '#000';
    if (op.kind === 'Fill') {
      fill(ctx, op.data === 'cover', 0, 0, ctx.canvas.width, ctx.canvas.height);
    } else if (op.kind === 'Rect') {
      const { x, y, w, h } = op.data.rect;
      fill(ctx, op.data.mode === 'cover', x * s, y * s, w * s, h * s);
    } else {
      const { points, radius, mode } = op.data;
      ctx.globalCompositeOperation = mode === 'cover' ? 'source-over' : 'destination-out';
      ctx.lineCap = ctx.lineJoin = 'round';
      ctx.lineWidth = Math.max(1, radius * s * 2);
      ctx.beginPath();
      points.forEach((p, i) => (i ? ctx.lineTo(p.x * s, p.y * s) : ctx.moveTo(p.x * s, p.y * s)));
      // A single point still draws a dot thanks to the round cap.
      if (points.length === 1 && points[0]) ctx.lineTo(points[0].x * s, points[0].y * s);
      ctx.stroke();
    }
    this.texture?.source.update();
  }
}

function fill(
  ctx: CanvasRenderingContext2D,
  cover: boolean,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  if (cover) ctx.fillRect(x, y, w, h);
  else ctx.clearRect(x, y, w, h);
}
