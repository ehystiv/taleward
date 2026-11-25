import type { Grid, GridShape } from '../../../bindings';
import type { Box, WorldPoint } from './types';

/** Cell size used while the map has no grid size yet. */
export const DEFAULT_CELL = 64;

const SQRT3 = Math.sqrt(3);

/** A grid with every optional field resolved. Hexes are pointy-top; `size` is their width. */
export type GridSpec = { shape: GridShape; size: number; ox: number; oy: number };

const mod = (value: number, period: number) => ((value % period) + period) % period;

/**
 * The offset is reduced to one lattice period, which draws the same grid but keeps the line
 * loops short whatever a file says. A hex lattice repeats every two rows vertically.
 */
export const gridSpec = (grid: Grid): GridSpec => {
  const size = grid.size > 0 ? grid.size : DEFAULT_CELL;
  const periodY = grid.shape === 'square' ? size : 3 * (size / SQRT3);
  return {
    shape: grid.shape,
    size,
    ox: mod(Number.isFinite(grid.offsetX) ? grid.offsetX : 0, size),
    oy: mod(Number.isFinite(grid.offsetY) ? grid.offsetY : 0, periodY),
  };
};

const hexRadius = (g: GridSpec) => g.size / SQRT3;
// Hex (0, 0) sits so that its bounding box starts at the offset, like a square cell.
const hexOrigin = (g: GridSpec): WorldPoint => ({ x: g.ox + g.size / 2, y: g.oy + hexRadius(g) });

const axialToPixel = (g: GridSpec, q: number, r: number): WorldPoint => {
  const o = hexOrigin(g);
  return { x: o.x + g.size * (q + r / 2), y: o.y + hexRadius(g) * 1.5 * r };
};

/** Cube-rounds fractional axial coordinates (Red Blob Games). */
const roundAxial = (q: number, r: number) => {
  const s = -q - r;
  let rq = Math.round(q);
  let rr = Math.round(r);
  const rs = Math.round(s);
  const dq = Math.abs(rq - q);
  const dr = Math.abs(rr - r);
  const ds = Math.abs(rs - s);
  if (dq > dr && dq > ds) rq = -rr - rs;
  else if (dr > ds) rr = -rq - rs;
  return { q: rq, r: rr };
};

const pixelToAxial = (g: GridSpec, p: WorldPoint) => {
  const o = hexOrigin(g);
  const radius = hexRadius(g);
  const x = p.x - o.x;
  const y = p.y - o.y;
  return roundAxial(((SQRT3 / 3) * x - y / 3) / radius, ((2 / 3) * y) / radius);
};

/** Center of the cell that contains the point. */
export function cellCenter(g: GridSpec, p: WorldPoint): WorldPoint {
  if (g.shape === 'square') {
    return {
      x: g.ox + (Math.floor((p.x - g.ox) / g.size) + 0.5) * g.size,
      y: g.oy + (Math.floor((p.y - g.oy) / g.size) + 0.5) * g.size,
    };
  }
  const { q, r } = pixelToAxial(g, p);
  return axialToPixel(g, q, r);
}

/** Flat `[x1, y1, x2, y2, ...]` segments of the grid lines that touch the box; no edge is repeated. */
export function gridSegments(g: GridSpec, box: Box): number[] {
  const out: number[] = [];
  const right = box.x + box.w;
  const bottom = box.y + box.h;
  if (g.shape === 'square') {
    for (let x = g.ox + Math.ceil((box.x - g.ox) / g.size) * g.size; x <= right; x += g.size)
      out.push(x, box.y, x, bottom);
    for (let y = g.oy + Math.ceil((box.y - g.oy) / g.size) * g.size; y <= bottom; y += g.size)
      out.push(box.x, y, right, y);
    return out;
  }
  const radius = hexRadius(g);
  const o = hexOrigin(g);
  const rMin = Math.floor((box.y - o.y) / (radius * 1.5)) - 1;
  const rMax = Math.ceil((bottom - o.y) / (radius * 1.5)) + 1;
  for (let r = rMin; r <= rMax; r++) {
    const qMin = Math.floor((box.x - o.x) / g.size - r / 2) - 1;
    const qMax = Math.ceil((right - o.x) / g.size - r / 2) + 1;
    for (let q = qMin; q <= qMax; q++) {
      const c = axialToPixel(g, q, r);
      // Corners at -30 + 60i degrees.
      const corner = (i: number): [number, number] => {
        const a = ((60 * i - 30) * Math.PI) / 180;
        return [c.x + radius * Math.cos(a), c.y + radius * Math.sin(a)];
      };
      // The E, SE and SW edges; the other three belong to the neighbors.
      for (const [from, to] of [
        [5, 0],
        [0, 1],
        [1, 2],
      ] as const)
        out.push(...corner(from), ...corner(to));
    }
  }
  return out;
}
