import type { PlayerChange_Serialize as PlayerChange } from '../../bindings';
import { playerPinBuilder, playerTokenBuilder, playerViewBuilder } from '../../test/playerBuilders';
import { applyPlayerChange } from './applyChange';

const rect = { x: 1, y: 2, w: 3, h: 4 };
const goblin = playerTokenBuilder({ id: 't1', label: 'Goblin' });
const door = playerPinBuilder({ id: 'p1' });
const base = playerViewBuilder({
  tokens: [goblin],
  pins: [door],
  image: { path: '/a.png', title: 'Ogre' },
  view: rect,
});

describe('applyPlayerChange', () => {
  it.each<{ name: string; change: PlayerChange; expected: Partial<typeof base> }>([
    {
      name: 'adds a new token',
      change: { kind: 'TokenUpserted', data: playerTokenBuilder({ id: 't2' }) },
      expected: { tokens: [goblin, playerTokenBuilder({ id: 't2' })] },
    },
    {
      name: 'replaces a known token',
      change: { kind: 'TokenUpserted', data: { ...goblin, x: 5 } },
      expected: { tokens: [{ ...goblin, x: 5 }] },
    },
    {
      name: 'removes a token',
      change: { kind: 'TokenRemoved', data: 't1' },
      expected: { tokens: [] },
    },
    {
      name: 'adds a pin',
      change: { kind: 'PinUpserted', data: playerPinBuilder({ id: 'p2' }) },
      expected: { pins: [door, playerPinBuilder({ id: 'p2' })] },
    },
    { name: 'removes a pin', change: { kind: 'PinRemoved', data: 'p1' }, expected: { pins: [] } },
    {
      name: 'sets the active token',
      change: { kind: 'ActiveTokenChanged', data: 't1' },
      expected: { activeTokenId: 't1' },
    },
    {
      name: 'shows an image',
      change: { kind: 'ShowImage', data: { path: '/b.png', title: 'Elf' } },
      expected: { image: { path: '/b.png', title: 'Elf' } },
    },
    { name: 'hides the image', change: { kind: 'HideImage' }, expected: { image: null } },
    { name: 'blanks the screen', change: { kind: 'Blank', data: true }, expected: { blank: true } },
    {
      name: 'takes the sent rectangle',
      change: { kind: 'ViewSent', data: { x: 9, y: 9, w: 9, h: 9 } },
      expected: { view: { x: 9, y: 9, w: 9, h: 9 } },
    },
    { name: 'drops the sent rectangle on fit', change: { kind: 'Fit' }, expected: { view: null } },
  ])('$name', ({ change, expected }) => {
    expect(applyPlayerChange(base, change)).toEqual({ ...base, ...expected });
  });

  it.each<PlayerChange>([
    { kind: 'MapShown' },
    { kind: 'Reloaded' },
    { kind: 'FogChanged', data: { mapId: 'm1', op: { kind: 'Reset' } } },
  ])('leaves the view alone for $kind, which is handled by refetching or painting', (change) => {
    expect(applyPlayerChange(base, change)).toBe(base);
  });
});
