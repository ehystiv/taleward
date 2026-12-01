import { isValidDice } from '../../lib/dice';
import type { FieldType, GameSystem, StatField, StatValue } from '../../bindings';

export type Stats = Record<string, StatValue>;
export type StatError = 'integer' | 'modifier' | 'dice' | 'range';
export type StatParse = { ok: true; value: StatValue | null } | { ok: false; error: StatError };

const INTEGER = /^[+-]?\d+$/;

/** An explicit sign, as modifiers are always shown. */
export const formatModifier = (n: number) => (n >= 0 ? `+${n}` : `${n}`);

/** The editable text of a stored value. */
export function statInputText(type: FieldType, value: StatValue | undefined): string {
  if (value === undefined || type === 'bool') return '';
  if (type === 'modifier' && typeof value === 'number') return formatModifier(value);
  return String(value);
}

export interface Bounds {
  min?: number | null;
  max?: number | null;
}

const inBounds = (n: number, { min, max }: Bounds) =>
  (min == null || n >= min) && (max == null || n <= max);

/** Turns what the user typed into the stored value; empty text clears the stat. */
export function parseStatInput(type: FieldType, text: string, bounds: Bounds = {}): StatParse {
  const trimmed = text.trim();
  if (trimmed === '') return { ok: true, value: null };
  switch (type) {
    case 'number':
    case 'modifier':
      if (!INTEGER.test(trimmed)) {
        return { ok: false, error: type === 'number' ? 'integer' : 'modifier' };
      }
      return inBounds(Number(trimmed), bounds)
        ? { ok: true, value: Number(trimmed) }
        : { ok: false, error: 'range' };
    case 'dice':
      return isValidDice(trimmed) ? { ok: true, value: trimmed } : { ok: false, error: 'dice' };
    default:
      return { ok: true, value: text };
  }
}

/** Display text of a stored value; booleans are the caller's to translate. */
export function formatStat(type: FieldType, value: StatValue): string {
  return type === 'modifier' && typeof value === 'number' ? formatModifier(value) : String(value);
}

export const hasValue = (value: StatValue | undefined): value is StatValue =>
  value !== undefined && value !== '';

export const fieldWithRole = (system: GameSystem, role: 'hp' | 'initiative') =>
  system.fields.find((f) => f.role === role);

/** Stored stats whose key the system does not define. */
export function otherStats(system: GameSystem, stats: Stats): [string, StatValue][] {
  const known = new Set(system.fields.map((f) => f.key));
  return Object.entries(stats).filter(([key, value]) => !known.has(key) && hasValue(value));
}

export interface FieldGroup {
  /** Group id; null for fields outside any group. */
  id: string | null;
  /** Group label; null for fields outside any group. */
  group: string | null;
  fields: StatField[];
}

/** Fields split by group in the system's group order, ungrouped last; empty sections are dropped. */
export function groupFields(system: GameSystem, fields: StatField[]): FieldGroup[] {
  const groups = system.groups ?? [];
  const known = new Set(groups.map((g) => g.id));
  return [
    ...groups.map(({ id, label }) => ({
      id,
      group: label,
      fields: fields.filter((f) => f.group === id),
    })),
    { id: null, group: null, fields: fields.filter((f) => !f.group || !known.has(f.group)) },
  ].filter((g) => g.fields.length > 0);
}

/** Role fields are shown as boxes; the rest follow the system's group order, ungrouped last. */
export const plainFieldGroups = (system: GameSystem) =>
  groupFields(
    system,
    system.fields.filter((f) => !f.role),
  );

/** The text a new NPC starts with for each field that has a default. */
export function defaultEdits(system: GameSystem): Record<string, string | boolean> {
  const edits: Record<string, string | boolean> = {};
  for (const field of system.fields) {
    if (field.default == null) continue;
    edits[field.key] =
      field.type === 'bool' ? field.default === true : statInputText(field.type, field.default);
  }
  return edits;
}
