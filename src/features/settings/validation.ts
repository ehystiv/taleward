import type { BoxColor, FieldRole, FieldType } from '../../bindings';

export interface DraftField {
  /** Client-only identity so rows keep their place while the key is being typed. */
  uid: string;
  key: string;
  label: string;
  type: FieldType;
  role: FieldRole | '';
  group: string;
}

export type FieldProblem = 'emptyKey' | 'badKey' | 'duplicateKey' | 'duplicateRole';

export interface Validation {
  /** First problem of each field, by uid. */
  fields: Map<string, FieldProblem>;
  noFields: boolean;
  /** Whether Save must stay disabled. */
  blocked: boolean;
}

const KEY = /^[A-Za-z0-9_]+$/;

/** Mirrors the core's checks so errors show before Save is pressed. */
export function validateFields(fields: DraftField[]): Validation {
  const problems = new Map<string, FieldProblem>();
  const keys = new Set<string>();
  const roles = new Set<string>();
  for (const f of fields) {
    if (!f.key) problems.set(f.uid, 'emptyKey');
    else if (!KEY.test(f.key)) problems.set(f.uid, 'badKey');
    else if (keys.has(f.key)) problems.set(f.uid, 'duplicateKey');
    else if (f.role && roles.has(f.role)) problems.set(f.uid, 'duplicateRole');
    keys.add(f.key);
    if (f.role) roles.add(f.role);
  }
  const noFields = fields.length === 0;
  return { fields: problems, noFields, blocked: problems.size > 0 || noFields };
}

export const isValidSystemId = (id: string) => /^[A-Za-z0-9_-]+$/.test(id);

export interface DraftCondition {
  uid: string;
  label: string;
  key: string;
  color: BoxColor;
  /** Until the key is edited by hand it follows the label. */
  keyTouched: boolean;
}

export type ConditionProblem = 'emptyLabel' | 'emptyKey' | 'badKey' | 'duplicateKey';

const CONDITION_KEY = /^[a-z0-9_-]+$/;

export const slugify = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');

/** Mirrors the core's condition checks; the first problem of each row, by uid. */
export function validateConditions(conditions: DraftCondition[]): Map<string, ConditionProblem> {
  const problems = new Map<string, ConditionProblem>();
  const keys = new Set<string>();
  for (const c of conditions) {
    if (!c.label.trim()) problems.set(c.uid, 'emptyLabel');
    else if (!c.key) problems.set(c.uid, 'emptyKey');
    else if (!CONDITION_KEY.test(c.key)) problems.set(c.uid, 'badKey');
    else if (keys.has(c.key)) problems.set(c.uid, 'duplicateKey');
    keys.add(c.key);
  }
  return problems;
}
