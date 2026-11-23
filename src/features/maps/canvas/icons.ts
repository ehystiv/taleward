import { Texture } from 'pixi.js';

const sources = import.meta.glob('../../../assets/map-icons/*.svg', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

const svgBySlug = new Map(
  Object.entries(sources).map(([path, svg]) => [/([^/]+)\.svg$/.exec(path)?.[1] ?? path, svg]),
);

const SIZE = 128;
const cache = new Map<string, Promise<Texture | null>>();

/** White glyph texture of an icon slug, so sprites can tint it; null for unknown slugs. */
export function iconTexture(slug: string): Promise<Texture | null> {
  const svg = svgBySlug.get(slug);
  if (!svg) return Promise.resolve(null);
  let texture = cache.get(slug);
  if (!texture) {
    texture = rasterize(svg.replaceAll('currentColor', '#fff'));
    cache.set(slug, texture);
  }
  return texture;
}

async function rasterize(svg: string): Promise<Texture | null> {
  const image = new Image(SIZE, SIZE);
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  try {
    await image.decode();
  } catch {
    return null;
  }
  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  canvas.getContext('2d')?.drawImage(image, 0, 0, SIZE, SIZE);
  return Texture.from(canvas);
}
