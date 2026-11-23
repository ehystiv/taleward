import type { Token } from './types';

const LOW_HP = 0.25;
export const MAX_BADGES = 3;

type Combatant = Pick<Token, 'hp' | 'hpMax' | 'inInitiative'>;

/** HP bar fill (0..1), or null when the token shows no bar. */
export function hpRatio({ hp, hpMax, inInitiative }: Combatant): number | null {
  if (!inInitiative || hp === null || !hpMax || hpMax <= 0) return null;
  return Math.min(1, Math.max(0, hp / hpMax));
}

export const isLowHp = (ratio: number) => ratio < LOW_HP;

/** Out of the fight: in initiative with no HP left. */
export const isDefeated = ({ hp, inInitiative }: Combatant) => inInitiative && hp === 0;

export type Badge = { key: string; text: string };

/** The first badges to draw and how many conditions are left out ("+N"). */
export function badgesOf(conditions: Token['conditions']): { shown: Badge[]; extra: number } {
  const shown = conditions.slice(0, MAX_BADGES).map((c) => ({
    key: c.key,
    text: c.rounds
      ? String(c.rounds)
      : (c.label ?? c.key.replace(/^custom:/, '')).charAt(0).toUpperCase(),
  }));
  return { shown, extra: Math.max(0, conditions.length - MAX_BADGES) };
}

/** Badge centers relative to the token center, from the top-right corner going left. */
export function badgeCenter(radius: number, badgeRadius: number, index: number) {
  return { x: radius * 0.75 - index * badgeRadius * 1.9, y: -radius * 0.85 };
}
