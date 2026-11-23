import { hexToNumber, readColors, resolveColor } from './colors';

describe('resolveColor', () => {
  const style = { getPropertyValue: (name: string) => (name === '--cat-npc' ? '#445566' : '') };

  it.each([
    ['var(--cat-npc)', 0x445566],
    ['#112233', 0x112233],
    ['var(--missing)', 0xabcdef],
  ])('resolves %s', (value, expected) => {
    expect(resolveColor(style, value, 0xabcdef)).toBe(expected);
  });
});

describe('hexToNumber', () => {
  it.each([
    ['#ff0000', 0xff0000],
    ['#D0AB6C', 0xd0ab6c],
    ['red', 0xd0ab6c],
  ])('reads %s', (value, expected) => {
    expect(hexToNumber(value)).toBe(expected);
  });
});

describe('readColors', () => {
  const style = (vars: Record<string, string>) => ({
    getPropertyValue: (name: string) => vars[name] ?? '',
  });

  it('reads token colors from the CSS variables', () => {
    const colors = readColors(style({ '--danger': ' #112233', '--cat-npc': '#445566' }));

    expect(colors.alignment.enemy).toBe(0x112233);
    expect(colors.box.blue).toBe(0x445566);
  });

  it('falls back to built-in colors when a variable is missing', () => {
    expect(readColors(style({})).alignment.ally).toBe(0x2fbc64);
  });
});
