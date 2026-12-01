import { fieldBuilder, groupedSystemBuilder } from '../../test/builders';
import { dnd5eSystem } from '../../test/fixtures';
import {
  formatModifier,
  formatStat,
  otherStats,
  parseStatInput,
  plainFieldGroups,
  statInputText,
} from './stats';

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
    expect(otherStats(dnd5eSystem, { ac: 15, bounty: 120 })).toEqual([['bounty', 120]]);
  });

  it('groups fields without a role by group, ungrouped last', () => {
    const system = groupedSystemBuilder(
      [{ id: 'abilities', label: 'Abilities' }],
      [
        fieldBuilder('ac'),
        fieldBuilder('str', { group: 'abilities' }),
        fieldBuilder('dex', { group: 'abilities' }),
        fieldBuilder('speed', { type: 'text' }),
        fieldBuilder('hp_max', { role: 'hp' }),
      ],
    );

    expect(plainFieldGroups(system).map((g) => [g.group, g.fields.length])).toEqual([
      ['Abilities', 2],
      [null, 2],
    ]);
  });

  it('follows the group order of the system, not the field order', () => {
    const system = groupedSystemBuilder(
      [
        { id: 'saves', label: 'Saves' },
        { id: 'abilities', label: 'Abilities' },
        { id: 'senses', label: 'Senses' },
      ],
      [
        fieldBuilder('dmg'),
        fieldBuilder('brawn', { group: 'abilities' }),
        fieldBuilder('save_dex', { group: 'saves' }),
        fieldBuilder('finesse', { group: 'abilities' }),
      ],
    );

    expect(plainFieldGroups(system).map((g) => g.fields.map((f) => f.key))).toEqual([
      ['save_dex'],
      ['brawn', 'finesse'],
      ['dmg'],
    ]);
  });
});
