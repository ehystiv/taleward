import type {
  FieldType,
  GameSystem,
  GameSystem_Serialize,
  StatField_Deserialize,
  StatValue,
} from '../../bindings';
import { newKeyedRow } from './KeyedColorRows';
import { newGroup, type NewDraftGroup } from './GroupsEditor';
import { slugify, type DraftKeyedRow, type DraftField, type DraftGroup } from './validation';

let nextUid = 0;
export const newUid = () => `field-${++nextUid}`;

/** The editable draft fields of a stored system. */
export const toDraft = (system: GameSystem_Serialize): DraftField[] =>
  system.fields.map((f) => ({
    uid: newUid(),
    key: f.key,
    label: f.label,
    type: f.type,
    role: f.role ?? '',
    group: f.group ?? '',
    default: f.default === undefined ? '' : String(f.default),
    min: f.min === undefined ? '' : String(f.min),
    max: f.max === undefined ? '' : String(f.max),
    help: f.help ?? '',
    formula: f.formula ?? '',
  }));

export const toDraftGroups = (system: GameSystem_Serialize): NewDraftGroup[] =>
  system.groups.map((g) => newGroup(g));

export const toDraftConditions = (system: GameSystem_Serialize): DraftKeyedRow[] =>
  system.conditions.map((c) => newKeyedRow(c));

export const toDraftRarities = (system: GameSystem_Serialize): DraftKeyedRow[] =>
  system.rarities.map((r) => newKeyedRow(r));

/** The key a new field gets from its label: a slug that no other field uses. */
export function keyFromLabel(label: string, taken: string[]): string {
  const base = slugify(label);
  if (!base) return '';
  let key = base;
  for (let n = 2; taken.includes(key); n++) key = `${base}_${n}`;
  return key;
}

/** Bounds and formulas only exist on number types; stale ones would block Save behind hidden inputs. */
export const typeChanges = (type: FieldType): Partial<DraftField> =>
  type === 'number' || type === 'modifier' ? { type } : { type, min: '', max: '', formula: '' };

/** A computed field has no default or range; stale ones would block Save behind disabled inputs. */
export const formulaChanges = (formula: string): Partial<DraftField> =>
  formula.trim() ? { formula, default: '', min: '', max: '' } : { formula };

/** The validated draft text as the typed default of its field. */
function toDefault({ type, default: raw = '' }: DraftField): StatValue | undefined {
  const text = type === 'text' || type === 'dice' ? raw.trim() : raw;
  if (!text) return undefined;
  if (type === 'number' || type === 'modifier') return Number(text);
  return type === 'bool' ? text === 'true' : text;
}

export const toField = (f: DraftField): StatField_Deserialize => ({
  key: f.key,
  label: f.label,
  type: f.type,
  role: f.role || null,
  group: f.group || null,
  default: toDefault(f),
  min: f.min ? Number(f.min) : undefined,
  max: f.max ? Number(f.max) : undefined,
  help: f.help?.trim() || undefined,
  formula: f.formula?.trim() || undefined,
});

/**
 * The draft as a system for the preview. Keys are the draft uids, so duplicate or blank keys
 * stay distinct; fields in `flagged` lose their default.
 */
export function previewSystem(
  fields: DraftField[],
  groups: DraftGroup[],
  flagged: ReadonlySet<string>,
): GameSystem {
  return {
    format: 'taleward-system',
    formatVersion: 3,
    id: 'preview',
    name: '',
    version: '',
    author: '',
    license: '',
    conditions: [],
    rarities: [],
    groups: groups.map(({ id, label }) => ({ id, label: label.trim() })),
    fields: fields.map((f, i) => {
      const field = toField(f);
      // Only the first field with a role keeps it; later ones show in their group with the error mark.
      const duplicateRole = f.role !== '' && fields.findIndex((o) => o.role === f.role) !== i;
      return {
        ...field,
        role: duplicateRole ? null : field.role,
        key: f.uid,
        label: f.label.trim() || f.key,
        default: flagged.has(f.uid) ? undefined : field.default,
      };
    }),
  };
}
