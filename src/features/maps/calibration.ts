import type { Grid } from '../../bindings';
import type { WorldPoint } from './canvas/types';

const SQRT3 = Math.sqrt(3);

const mod = (value: number, size: number) => ((value % size) + size) % size;
const round = (value: number) => Math.round(value * 100) / 100;

type Calibrated = Pick<Grid, 'size' | 'offsetX' | 'offsetY'>;

/**
 * Size and offset of a grid from two clicks, or null when they are too close.
 * Square: opposite corners of one cell. Hex (pointy-top, `size` is the width): the left and right
 * edges of one hex, clicked at mid-height, so the clicks also give its center.
 */
export function calibrateGrid(
  shape: Grid['shape'],
  a: WorldPoint,
  b: WorldPoint,
): Calibrated | null {
  const dx = Math.abs(b.x - a.x);
  const size = shape === 'square' ? (dx + Math.abs(b.y - a.y)) / 2 : dx;
  if (size < 1) return null;

  if (shape === 'square') {
    return {
      size: round(size),
      offsetX: round(mod(Math.min(a.x, b.x), size)),
      offsetY: round(mod(Math.min(a.y, b.y), size)),
    };
  }
  const radius = size / SQRT3;
  const cx = (a.x + b.x) / 2;
  const cy = (a.y + b.y) / 2;
  // Rows are 1.5 radii apart and every other row is shifted by half a hex.
  const offsetY = mod(cy - radius, radius * 1.5);
  const row = Math.round((cy - radius - offsetY) / (radius * 1.5));
  return {
    size: round(size),
    offsetX: round(mod(cx - size / 2 - (row * size) / 2, size)),
    offsetY: round(offsetY),
  };
}
