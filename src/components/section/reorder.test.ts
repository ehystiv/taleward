import { summaryOf, noteBuilder } from '../../test/builders';
import { isReorderable, placementAfterDrop } from './reorder';

const list = ['a', 'b', 'c', 'd'].map((id) => summaryOf(noteBuilder({ id })));

describe('placementAfterDrop', () => {
  it.each([
    ['first to the middle', 'a', 'c', { afterId: 'c', beforeId: 'd' }],
    ['last to the front', 'd', 'a', { afterId: null, beforeId: 'a' }],
    ['middle one step back', 'c', 'b', { afterId: 'a', beforeId: 'b' }],
  ])('%s', (_name, active, over, expected) => {
    expect(placementAfterDrop(list, active, over)).toEqual({ folderId: null, ...expected });
  });

  it.each([
    ['dropped on itself', 'a', 'a'],
    ['unknown card', 'zzz', 'a'],
    ['unknown target', 'a', 'zzz'],
  ])('does nothing when %s', (_name, active, over) => {
    expect(placementAfterDrop(list, active, over)).toBeNull();
  });
});

describe('isReorderable', () => {
  it('needs every card in the same folder', () => {
    const mixed = [...list, summaryOf(noteBuilder({ folderId: 'f1' }))];

    expect(isReorderable(list)).toBe(true);
    expect(isReorderable(mixed)).toBe(false);
  });
});
