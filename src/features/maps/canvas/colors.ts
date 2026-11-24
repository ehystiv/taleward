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
  gold: number;
  muted: number;
  hpOk: number;
  hpLow: number;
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

/** Resolves a `#rrggbb` or `var(--token)` string against the theme. */
export function resolveColor(style: StyleReader, value: string, fallback: number) {
  const name = /--[\w-]+/.exec(value)?.[0];
  return name ? parseHex(style.getPropertyValue(name), fallback) : parseHex(value, fallback);
}

export function readColors(style: StyleReader): CanvasColors {
  const read = (token: string, fallback: number) => resolveColor(style, token, fallback);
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
    gold: read('--gold', 0xd0ab6c),
    muted: read('--text-muted', 0x94826f),
    hpOk: read('--sec-gear', 0x2fbc64),
    hpLow: read('--danger', 0xe34640),
    area: read('--act-move', 0xd7a42c),
    grid: 0xd0ab6c,
  };
}
