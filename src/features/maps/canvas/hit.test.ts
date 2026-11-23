import { hitTest, type Hittable } from './hit';

const token = (id: string, x: number, y: number): Hittable => ({
  kind: 'token',
  id,
  shape: 'circle',
  x,
  y,
  r: 20,
});
const pin = (id: string, x: number, y: number): Hittable => ({
  kind: 'pin',
  id,
  shape: 'circle',
  x,
  y,
  r: 15,
});
const area: Hittable = { kind: 'area', id: 'a', shape: 'rect', x: 0, y: 0, w: 300, h: 300 };

describe('hitTest', () => {
  it.each([
    ['nothing in range', [token('t', 500, 500)], { x: 0, y: 0 }, null],
    [
      'a token inside its circle',
      [token('t', 100, 100)],
      { x: 110, y: 110 },
      { kind: 'token', id: 't' },
    ],
    ['a token outside its circle', [token('t', 100, 100)], { x: 125, y: 125 }, null],
    ['a text area', [area], { x: 10, y: 10 }, { kind: 'area', id: 'a' }],
    [
      'a token over a text area',
      [area, token('t', 100, 100)],
      { x: 100, y: 100 },
      { kind: 'token', id: 't' },
    ],
    [
      'a pin over a text area',
      [pin('p', 100, 100), area],
      { x: 100, y: 100 },
      { kind: 'pin', id: 'p' },
    ],
    [
      'a token over a pin',
      [token('t', 100, 100), pin('p', 100, 100)],
      { x: 100, y: 100 },
      { kind: 'token', id: 't' },
    ],
    [
      'the later one when two tokens overlap',
      [token('a', 100, 100), token('b', 105, 100)],
      { x: 102, y: 100 },
      { kind: 'token', id: 'b' },
    ],
  ])('picks %s', (_name, items, point, expected) => {
    expect(hitTest(items, point)).toEqual(expected);
  });
});
