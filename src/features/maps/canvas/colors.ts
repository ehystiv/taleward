import type { Alignment, BoxColor } from '../../../bindings';
import { boxColors } from '../../npcs/boxColors';

/** Theme colors as 0xRRGGBB numbers, read once from the CSS tokens. */
export type CanvasColors = {
  alignment: Record<Alignment, number>;
  box: Record<BoxColor, number>;
  text: number;
  deep: number;
  inset: number;
  selection: number;
  area: number;
  grid: number;
};

type StyleReader = { getPropertyValue(name: string): string };

const parseHex = (value: string, fallback: number) => {
  const hex = /^#([0-9a-f]{6})$/i.exec(value.trim())?.[1];
  return hex ? parseInt(hex, 16) : fallback;
};

/** Parses a `#rrggbb` string; used for the per-map grid color. */
export const hexToNumber = (value: string) => parseHex(value, 0xd0ab6c);

export function readColors(style: StyleReader): CanvasColors {
  const read = (token: string, fallback: number) => {
    const name = /--[\w-]+/.exec(token)?.[0] ?? token;
    return parseHex(style.getPropertyValue(name), fallback);
  };
  return {
    alignment: {
      ally: read('--sec-gear', 0x2fbc64),
      enemy: read('--danger', 0xe34640),
      neutral: read('--gold', 0xd0ab6c),
    },
    box: Object.fromEntries(boxColors.map((c) => [c.color, read(c.token, 0xd0ab6c)])) as Record<
      BoxColor,
      number
    >,
    text: read('--text', 0xe8dcc4),
    deep: read('--surface-deep', 0x060602),
    inset: read('--surface-inset', 0x160a12),
    selection: read('--gold-light', 0xe7ce92),
    area: read('--act-move', 0xd7a42c),
    grid: 0xd0ab6c,
  };
}
