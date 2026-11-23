import { Graphics } from 'pixi.js';
import type { Grid } from '../../../bindings';
import { hexToNumber } from './colors';
import { gridSegments, gridSpec } from './grid';
import type { Box } from './types';
import { containsBox, growBox, intersectBox } from './viewportMath';

/** Below this cell size on screen the grid is skipped: it would be a solid smear. */
const MIN_CELL_PX = 6;
const REGION_MARGIN = 0.5;

/**
 * Draws only the region around the viewport as hairlines. It redraws when the view leaves that
 * region, the grid changes or the cells become too small to show, never on every pan or zoom frame.
 */
export class GridLayer {
  readonly graphics = new Graphics();
  private drawn: Box | null = null;
  private key = '';

  constructor(private world: { w: number; h: number }) {}

  update(grid: Grid, view: Box, zoom: number) {
    const spec = gridSpec(grid);
    const visible = grid.visible && spec.size * zoom >= MIN_CELL_PX;
    const key = JSON.stringify([grid, visible]);
    if (key !== this.key) this.drawn = null;
    this.key = key;
    if (!visible) {
      this.graphics.clear();
      return;
    }
    const bounds = { x: 0, y: 0, w: this.world.w, h: this.world.h };
    const inside = intersectBox(view, bounds);
    if (this.drawn && containsBox(this.drawn, inside)) return;

    const region = intersectBox(growBox(inside, REGION_MARGIN), bounds);
    this.drawn = region;
    const segments = gridSegments(spec, region);
    this.graphics.clear();
    for (let i = 0; i < segments.length; i += 4) {
      this.graphics
        .moveTo(segments[i] ?? 0, segments[i + 1] ?? 0)
        .lineTo(segments[i + 2] ?? 0, segments[i + 3] ?? 0);
    }
    this.graphics.stroke({
      width: 1,
      color: hexToNumber(grid.color),
      alpha: grid.opacity ?? 0.4,
      pixelLine: true,
    });
  }
}
