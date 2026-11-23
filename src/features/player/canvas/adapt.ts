import type { PlayerPin_Serialize, PlayerToken_Serialize } from '../../../bindings';
import type { Pin, Token } from '../../maps/canvas/types';
import { boxToken } from '../../npcs/boxColors';

/** The players' token in the shape the shared token view draws; GM-only fields stay empty. */
export const tokenOf = (t: PlayerToken_Serialize): Token => ({
  ...t,
  mapId: '',
  entityId: null,
  hidden: false,
  hp: null,
  hpMax: null,
  initiative: null,
  inInitiative: false,
  // The core sends labels, not keys; the label doubles as the badge key.
  conditions: t.conditions.map((c) => ({ key: c.label, label: c.label, rounds: null })),
});

/** The players' pin in the shape the shared pin view draws. */
export const pinOf = (p: PlayerPin_Serialize): Pin => ({
  ...p,
  mapId: '',
  body: null,
  targetEntityId: null,
  targetMapId: null,
  hidden: false,
});

/** Badge key (the condition label) to CSS color for every condition on the given tokens. */
export function badgeColors(tokens: readonly PlayerToken_Serialize[]): Map<string, string> {
  const colors = new Map<string, string>();
  for (const token of tokens)
    for (const c of token.conditions) if (c.color) colors.set(c.label, boxToken(c.color));
  return colors;
}
