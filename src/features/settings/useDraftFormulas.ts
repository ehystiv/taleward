import type { FormulaProblem } from '../../bindings';
import type { Stats } from '../npcs/stats';
import { toField } from './draftSystem';
import { useStatPreview } from '../npcs/useStatPreview';
import type { DraftField } from './validation';

/**
 * What the core says about the formulas of the draft fields, by field uid; the defaults are the inputs.
 * Fields the editor already flags (`skip`) are not reported twice.
 */
export function useDraftFormulas(fields: DraftField[], skip: ReadonlyMap<string, unknown>) {
  const stored = fields.map(toField);
  const defaults: Stats = {};
  for (const { key, default: value } of stored) if (value != null) defaults[key] = value;
  const { values, problems, pending, failed } = useStatPreview(stored, defaults);

  const computed: Stats = {};
  const flagged = new Map<string, FormulaProblem>();
  for (const f of fields) {
    if (!f.formula?.trim()) continue;
    const value = values[f.key];
    if (value !== undefined) computed[f.uid] = value;
    const problem = problems[f.key];
    if (problem && !skip.has(f.uid)) flagged.set(f.uid, problem);
  }
  return { computed, problems: flagged, pending, failed };
}
