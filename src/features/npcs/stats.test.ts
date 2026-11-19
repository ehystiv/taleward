import { dnd5eSystem } from '../../test/fixtures';
import {
  formatModifier,
  formatStat,
  isValidDice,
  otherStats,
  parseStatInput,
  plainFieldGroups,
  statInputText,
} from './stats';

describe('isValidDice', () => {
  it.each([
    ['2d6+3', true],
    ['d20', true],
    ['1d8 + 2d6 - 1', true],
    ['4', true],
    ['2d', false],
    ['abc', false],
    ['2d6+', false],
    ['', false],
  ])('%j is %s', (text, valid) => {
    expect(isValidDice(text)).toBe(valid);
  });
});

describe('parseStatInput', () => {
  it.each([
    ['number', '14', { ok: true, value: 14 }],
    ['number', '12.5', { ok: false, error: 'integer' }],
    ['number', '', { ok: true, value: null }],
    ['modifier', '+3', { ok: true, value: 3 }],
    ['modifier', '-1', { ok: true, value: -1 }],
    ['modifier', 'two', { ok: false, error: 'modifier' }],
    ['dice', '2d6+3', { ok: true, value: '2d6+3' }],
    ['dice', '2d', { ok: false, error: 'dice' }],
    ['text', ' 30 ft ', { ok: true, value: ' 30 ft ' }],
  ] as const)('reads %s %j', (type, text, expected) => {
    expect(parseStatInput(type, text)).toEqual(expected);
  });
});

describe('modifier display', () => {
  it.each([
    [3, '+3'],
    [0, '+0'],
    [-2, '-2'],
  ])('shows %i as %s', (value, text) => {
    expect(formatModifier(value)).toBe(text);
    expect(formatStat('modifier', value)).toBe(text);
    expect(statInputText('modifier', value)).toBe(text);
  });
});

describe('system fields', () => {
  it('lists stored stats the system does not define', () => {
    expect(otherStats(dnd5eSystem, { ac: 15, bounty: 120, empty: null })).toEqual([
      ['bounty', 120],
    ]);
  });

  it('groups fields without a role by group label, in order', () => {
    expect(plainFieldGroups(dnd5eSystem).map((g) => [g.group, g.fields.length])).toEqual([
      [null, 4],
      ['Abilities', 2],
    ]);
  });
});
