import type { FieldRole, FieldType } from '../../bindings';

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
