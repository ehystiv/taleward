import type { EntityType } from '../../bindings';
import { linkColorVar } from './linkColor';

describe('linkColorVar', () => {
  it.each<[EntityType, string]>([
    ['item', '--link-item'],
    ['spell', '--link-item'],
    ['place', '--link-place'],
    ['npc', '--link-npc'],
    ['quest', '--link-quest'],
    ['faction', '--link-faction'],
    ['journal', '--link-journal'],
    ['note', '--link-note'],
    ['rule', '--link-rule'],
  ])('maps %s to %s', (type, name) => {
    expect(linkColorVar(type)).toBe(`var(${name})`);
  });
});
