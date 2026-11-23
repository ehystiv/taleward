import { describe, expect, it } from 'vitest';
import { customKey, describeCondition, hpBar, rollD20, rollInitiative } from './helpers';

describe('rollInitiative', () => {
  it.each([
    [3, 15, 18],
    [-1, 10, 9],
    [null, 12, 12],
  ])('adds modifier %s to a die of %s', (modifier, die, total) => {
    expect(rollInitiative(modifier, () => die)).toBe(total);
  });

  it('rolls the real die between 1 and 20', () => {
    const rolls = Array.from({ length: 200 }, rollD20);
    expect(Math.min(...rolls)).toBeGreaterThanOrEqual(1);
    expect(Math.max(...rolls)).toBeLessThanOrEqual(20);
  });
});

describe('hpBar', () => {
  it.each([
    [24, 30, { percent: 80, low: false }],
    [7, 30, { percent: 23, low: true }],
    [0, 7, { percent: 0, low: true }],
    [40, 30, { percent: 100, low: false }],
    [null, 30, null],
    [5, null, null],
  ])('hp %s of %s', (hp, max, expected) => {
    expect(hpBar(hp, max)).toEqual(expected);
  });
});

describe('customKey', () => {
  it.each([
    ['Hasted', 'custom:hasted'],
    ['  Half  Cover! ', 'custom:half-cover'],
    ['!!!', null],
  ])('%s', (text, key) => {
    expect(customKey(text)).toBe(key);
  });
});

describe('describeCondition', () => {
  const system = [{ key: 'poisoned', label: 'Poisoned', color: 'magenta' as const }];

  it('uses the system label and color', () => {
    const chip = describeCondition({ key: 'poisoned', label: null, rounds: 2 }, system);
    expect(chip).toEqual({ label: 'Poisoned', color: 'var(--cat-spell)', rounds: 2 });
  });

  it('uses the own label and a muted color for custom conditions', () => {
    const chip = describeCondition({ key: 'custom:hasted', label: 'Hasted', rounds: null }, system);
    expect(chip).toEqual({ label: 'Hasted', color: 'var(--text-muted)', rounds: null });
  });
});
