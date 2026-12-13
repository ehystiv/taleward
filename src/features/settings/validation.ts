import type { BoxColor, FieldRole, FieldType, FormulaProblem } from '../../bindings';
import { isValidDice } from '../../lib/dice';

export interface DraftField {
  /** Client-only identity so rows keep their place while the key is being typed. */
  uid: string;
  key: string;
  /** false while the key of a new field still follows its label. */
  keyTouched?: boolean;
  label: string;
  type: FieldType;
  role: FieldRole | '';
  /** Id of a group, '' for none. */
  group: string;
  /** What the user typed; '' (or missing) means unset. A bool default is 'true' or 'false'. */
  default?: string;
  min?: string;
  max?: string;
  help?: string;
  /** Arithmetic over other fields; '' (or missing) means unset. */
  formula?: string;
}

export interface DraftGroup {
  uid: string;
  /** Slug set when the group is created; renaming the label keeps it. */
  id: string;
  label: string;
}

export type FieldProblem =
  | 'emptyKey'
  | 'badKey'
  | 'duplicateKey'
  | 'duplicateRole'
  | 'unknownGroup'
  | 'formulaNotAllowed'
  | 'boundsNotAllowed'
  | 'badBound'
  | 'minAboveMax'
  | 'badDefault'
  | 'defaultOutOfRange';

/** Everything the editor knows about one field row. */
export interface RowProblems {
  field?: FieldProblem;
  /** The problem the core found in the formula. */
  formula?: FormulaProblem;
  /** The core is still checking the formulas, so `formula` may be stale. */
  checking?: boolean;
}

export interface Validation {
  /** First problem of each field, by uid. */
  fields: Map<string, FieldProblem>;
  noFields: boolean;
  /** Whether Save must stay disabled. */
  blocked: boolean;
}

const KEY = /^[A-Za-z0-9_]+$/;

const INTEGER = /^[+-]?\d+$/;

const fitsI32 = (text: string) => Math.abs(Number(text)) <= 2147483647;

/** Problems of the group, bounds and default of a field; the core checks the same. */
function detailProblem(f: DraftField, groups: DraftGroup[]): FieldProblem | undefined {
  if (f.group && !groups.some((g) => g.id === f.group)) return 'unknownGroup';
  const { min = '', max = '' } = f;
  const value = f.type === 'dice' ? (f.default ?? '').trim() : (f.default ?? '');
  const numeric = f.type === 'number' || f.type === 'modifier';
  if (f.formula?.trim() && (!numeric || value || min || max)) return 'formulaNotAllowed';
  if (!numeric && (min || max)) return 'boundsNotAllowed';
  if ((min && !INTEGER.test(min)) || (max && !INTEGER.test(max))) return 'badBound';
  if ((min && !fitsI32(min)) || (max && !fitsI32(max))) return 'badBound';
  if (min && max && Number(min) > Number(max)) return 'minAboveMax';
  if (!value) return undefined;
  if (numeric) {
    if (!INTEGER.test(value)) return 'badDefault';
    if ((min && Number(value) < Number(min)) || (max && Number(value) > Number(max)))
      return 'defaultOutOfRange';
  } else if (f.type === 'dice' && !isValidDice(value)) return 'badDefault';
  else if (f.type === 'bool' && value !== 'true' && value !== 'false') return 'badDefault';
  return undefined;
}

/** Mirrors the core's checks so errors show before Save is pressed. */
export function validateFields(fields: DraftField[], groups: DraftGroup[] = []): Validation {
  const problems = new Map<string, FieldProblem>();
  const keys = new Set<string>();
  const roles = new Set<string>();
  for (const f of fields) {
    if (!f.key) problems.set(f.uid, 'emptyKey');
    else if (!KEY.test(f.key)) problems.set(f.uid, 'badKey');
    else if (keys.has(f.key)) problems.set(f.uid, 'duplicateKey');
    else if (f.role && roles.has(f.role)) problems.set(f.uid, 'duplicateRole');
    else {
      const detail = detailProblem(f, groups);
      if (detail) problems.set(f.uid, detail);
    }
    keys.add(f.key);
    if (f.role) roles.add(f.role);
  }
  const noFields = fields.length === 0;
  return { fields: problems, noFields, blocked: problems.size > 0 || noFields };
}

export type GroupProblem = 'emptyLabel' | 'duplicateLabel';

/** The first problem of each group, by uid; labels compare trimmed and case-insensitively. */
export function validateGroups(groups: DraftGroup[]): Map<string, GroupProblem> {
  const problems = new Map<string, GroupProblem>();
  const labels = new Set<string>();
  for (const g of groups) {
    const label = g.label.trim().toLowerCase();
    if (!label) problems.set(g.uid, 'emptyLabel');
    else if (labels.has(label)) problems.set(g.uid, 'duplicateLabel');
    labels.add(label);
  }
  return problems;
}

export const isValidSystemId = (id: string) => /^[A-Za-z0-9_-]+$/.test(id);

export interface DraftKeyedRow {
  uid: string;
  label: string;
  key: string;
  color: BoxColor;
  /** Until the key is edited by hand it follows the label. */
  keyTouched: boolean;
}

export type KeyedRowProblem = 'emptyLabel' | 'emptyKey' | 'badKey' | 'duplicateKey';

const ROW_KEY = /^[a-z0-9_-]+$/;

export const slugify = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');

/** Mirrors the core's checks for conditions and rarities; the first problem of each row, by uid. */
export function validateKeyedRows(rows: DraftKeyedRow[]): Map<string, KeyedRowProblem> {
  const problems = new Map<string, KeyedRowProblem>();
  const keys = new Set<string>();
  for (const c of rows) {
    if (!c.label.trim()) problems.set(c.uid, 'emptyLabel');
    else if (!c.key) problems.set(c.uid, 'emptyKey');
    else if (!ROW_KEY.test(c.key)) problems.set(c.uid, 'badKey');
    else if (keys.has(c.key)) problems.set(c.uid, 'duplicateKey');
    keys.add(c.key);
  }
  return problems;
}
