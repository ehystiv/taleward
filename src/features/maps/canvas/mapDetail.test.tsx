import type { MapChange } from '../../../bindings';
import { applyMapChange } from './mapDetail';
import { mapDetailBuilder, pinBuilder, areaBuilder, tokenBuilder } from './mapBuilders';
import type { MapDetail } from './types';

const detail = mapDetailBuilder({
  tokens: [tokenBuilder({ id: 't1' })],
  pins: [pinBuilder({ id: 'p1' })],
  areas: [areaBuilder({ id: 'a1' })],
});

describe('applyMapChange', () => {
  it.each<[string, MapChange, (d: MapDetail) => unknown, unknown]>([
    [
      'updates a token',
      { kind: 'TokenUpserted', data: tokenBuilder({ id: 't1', x: 5 }) },
      (d) => d.tokens.map((t) => t.x),
      [5],
    ],
    [
      'adds a token',
      { kind: 'TokenUpserted', data: tokenBuilder({ id: 't2' }) },
      (d) => d.tokens.map((t) => t.id),
      ['t1', 't2'],
    ],
    [
      'removes a token',
      { kind: 'TokenRemoved', data: { mapId: 'm1', id: 't1' } },
      (d) => d.tokens,
      [],
    ],
    [
      'patches the tokens a combat write changed',
      {
        kind: 'EncounterUpdated',
        data: {
          mapId: 'm1',
          round: 2,
          activeTokenId: 't1',
          tokens: [tokenBuilder({ id: 't1', hp: 3 }), tokenBuilder({ id: 't2' })],
        },
      },
      (d) => d.tokens.map((t) => [t.id, t.hp]),
      [
        ['t1', 3],
        ['t2', null],
      ],
    ],
    [
      'ignores combat changes of another map',
      {
        kind: 'EncounterUpdated',
        data: {
          mapId: 'other',
          round: 1,
          activeTokenId: null,
          tokens: [tokenBuilder({ id: 't9' })],
        },
      },
      (d) => d.tokens.map((t) => t.id),
      ['t1'],
    ],
    [
      'adds a pin',
      { kind: 'PinUpserted', data: pinBuilder({ id: 'p2' }) },
      (d) => d.pins.length,
      2,
    ],
    ['removes a pin', { kind: 'PinRemoved', data: { mapId: 'm1', id: 'p1' } }, (d) => d.pins, []],
    [
      'updates an area',
      { kind: 'AreaUpserted', data: areaBuilder({ id: 'a1', body: 'Hall' }) },
      (d) => d.areas[0]?.body,
      'Hall',
    ],
    [
      'removes an area',
      { kind: 'AreaRemoved', data: { mapId: 'm1', id: 'a1' } },
      (d) => d.areas,
      [],
    ],
    [
      'replaces the map',
      { kind: 'MapUpdated', data: { ...detail.map, name: 'Renamed' } },
      (d) => d.map.name,
      'Renamed',
    ],
    [
      'ignores another map',
      { kind: 'TokenUpserted', data: tokenBuilder({ id: 't9', mapId: 'other' }) },
      (d) => d.tokens.length,
      1,
    ],
    [
      'ignores the removal of the map',
      { kind: 'MapRemoved', data: { mapId: 'm1' } },
      (d) => d.tokens.length,
      1,
    ],
  ])('%s', (_name, change, pick, expected) => {
    const next = applyMapChange(detail, change);

    expect(next && pick(next)).toEqual(expected);
  });

  it('leaves the map untouched on a reload, which the core handles by refetching', () => {
    expect(applyMapChange(detail, { kind: 'Reloaded' })).toBe(detail);
  });
});
