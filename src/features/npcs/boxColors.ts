import { msg } from '@lingui/core/macro';
import type { BoxColor } from '../../bindings';

export const boxColors: { color: BoxColor; name: ReturnType<typeof msg>; token: string }[] = [
  { color: 'blue', name: msg`Blue`, token: 'var(--cat-npc)' },
  { color: 'sage', name: msg`Sage`, token: 'var(--cat-quest)' },
  { color: 'teal', name: msg`Teal`, token: 'var(--cat-place)' },
  { color: 'magenta', name: msg`Magenta`, token: 'var(--cat-spell)' },
  { color: 'rose', name: msg`Rose`, token: 'var(--cat-item)' },
  { color: 'amber', name: msg`Amber`, token: 'var(--act-move)' },
  { color: 'violet', name: msg`Violet`, token: 'var(--act-duplicate)' },
  { color: 'green', name: msg`Green`, token: 'var(--sec-gear)' },
];

export const boxToken = (color: BoxColor) =>
  boxColors.find((c) => c.color === color)?.token ?? 'var(--gold)';
