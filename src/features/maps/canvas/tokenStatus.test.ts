import { badgeCenter, badgesOf, hpRatio, isDefeated, isLowHp } from './tokenStatus';

const combatant = (hp: number | null, hpMax: number | null, inInitiative = true) => ({
  hp,
  hpMax,
  inInitiative,
});

describe('hpRatio', () => {
  it.each([
    ['half', combatant(5, 10), 0.5],
    ['over the maximum', combatant(15, 10), 1],
    ['negative', combatant(-3, 10), 0],
    ['not in initiative', combatant(5, 10, false), null],
    ['no hp', combatant(null, 10), null],
    ['no maximum', combatant(5, null), null],
    ['zero maximum', combatant(0, 0), null],
  ])('%s', (_, token, expected) => {
    expect(hpRatio(token)).toBe(expected);
  });
});

describe('isLowHp', () => {
  it.each([
    [0.24, true],
    [0.25, false],
  ])('ratio %s is low: %s', (ratio, expected) => {
    expect(isLowHp(ratio)).toBe(expected);
  });
});

describe('isDefeated', () => {
  it.each([
    [combatant(0, 10), true],
    [combatant(1, 10), false],
    [combatant(0, 10, false), false],
    [combatant(null, null), false],
  ])('%j is defeated: %s', (token, expected) => {
    expect(isDefeated(token)).toBe(expected);
  });
});

describe('badgesOf', () => {
  const cond = (key: string, extra: { label?: string; rounds?: number } = {}) => ({
    key,
    label: extra.label ?? null,
    rounds: extra.rounds ?? null,
  });

  it.each([
    ['rounds when set', [cond('stunned', { rounds: 3 })], ['3'], 0],
    ['the key initial otherwise', [cond('stunned')], ['S'], 0],
    ['the label initial for custom ones', [cond('custom:x', { label: 'burning' })], ['B'], 0],
    ['the slug initial when a custom label is missing', [cond('custom:frozen')], ['F'], 0],
    [
      'three badges and +N for the rest',
      ['a', 'b', 'c', 'd', 'e'].map((k) => cond(k)),
      ['A', 'B', 'C'],
      2,
    ],
  ])('shows %s', (_, conditions, texts, extra) => {
    const result = badgesOf(conditions);

    expect(result.shown.map((b) => b.text)).toEqual(texts);
    expect(result.extra).toBe(extra);
  });
});

describe('badgeCenter', () => {
  it('lays badges out from the top-right going left', () => {
    const first = badgeCenter(20, 5, 0);
    const second = badgeCenter(20, 5, 1);

    expect(first.x).toBeGreaterThan(second.x);
    expect(first.y).toBe(second.y);
    expect(first.y).toBeLessThan(0);
  });
});
