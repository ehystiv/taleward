import { readFileSync } from 'node:fs';
import { join } from 'node:path';

type Rgb = [number, number, number];

const css = readFileSync(join(__dirname, 'tokens.css'), 'utf8');

const hex = (name: string): Rgb => {
  const value = new RegExp(`${name}:\\s*#([0-9a-f]{6})`, 'i').exec(css)?.[1];
  if (!value) throw new Error(`No hex color for ${name}`);
  return [0, 2, 4].map((i) => parseInt(value.slice(i, i + 2), 16)) as Rgb;
};

// --text-secondary is `color-mix(in srgb, var(--text) P%, var(--text-muted))`.
const secondary = (): Rgb => {
  const percent = Number(
    /--text-secondary:\s*color-mix\(in srgb, var\(--text\) (\d+)%/.exec(css)?.[1],
  );
  const [text, muted] = [hex('--text'), hex('--text-muted')];
  return text.map((c, i) => (c * percent + muted[i]! * (100 - percent)) / 100) as Rgb;
};

const channel = (c: number) => {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};
const luminance = ([r, g, b]: Rgb) =>
  0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
const contrast = (a: Rgb, b: Rgb) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
};

const texts: [string, () => Rgb][] = [
  ['--text', () => hex('--text')],
  ['--text-secondary', secondary],
  ['--text-muted', () => hex('--text-muted')],
];
const backgrounds = [
  '--bg-top',
  '--bg-bottom',
  '--surface',
  '--surface-inset',
  '--surface-modal',
  '--surface-deep',
  '--active-bg',
];

describe('text contrast (WCAG AA)', () => {
  it.each(texts.flatMap(([text, color]) => backgrounds.map((bg) => [text, bg, color] as const)))(
    '%s on %s is at least 4.5:1',
    (_text, bg, color) => {
      expect(contrast(color(), hex(bg))).toBeGreaterThanOrEqual(4.5);
    },
  );
});
