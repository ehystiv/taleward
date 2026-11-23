import type { Alignment, SystemCondition, TokenCondition } from '../../../bindings';
import { boxToken } from '../../npcs/boxColors';

/** Random d20 from the platform's CSPRNG. */
export function rollD20(): number {
  const [n] = crypto.getRandomValues(new Uint32Array(1));
  return 1 + ((n ?? 0) % 20);
}

/** d20 plus the NPC's modifier (0 when it has none); the die is injectable for tests. */
export const rollInitiative = (modifier: number | null, d20: () => number = rollD20) =>
  d20() + (modifier ?? 0);

const LOW_HP = 0.25;

/** Fill percentage of an HP bar, or null when the HP is unknown. */
export function hpBar(hp: number | null, hpMax: number | null) {
  if (hp === null || !hpMax) return null;
  const ratio = Math.min(Math.max(hp / hpMax, 0), 1);
  return { percent: Math.round(ratio * 100), low: ratio < LOW_HP };
}

export const alignmentColor: Record<Alignment, string> = {
  ally: 'var(--sec-gear)',
  enemy: 'var(--danger)',
  neutral: 'var(--gold)',
};

/** Key of a custom condition, or null when the label has no usable characters. */
export function customKey(label: string): string | null {
  const slug = label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug ? `custom:${slug}` : null;
}

/** What a chip shows for a token condition: the system's label and color, or the custom label. */
export function describeCondition(condition: TokenCondition, system: SystemCondition[]) {
  const known = system.find((c) => c.key === condition.key);
  return {
    label: known?.label ?? condition.label ?? condition.key,
    color: known ? boxToken(known.color) : 'var(--text-muted)',
    rounds: condition.rounds,
  };
}
