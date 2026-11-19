import { useLingui } from '@lingui/react/macro';
import type { StatField, StatValue } from '../../bindings';
import { formatStat } from './stats';

/** Display text of a stat value, with booleans as Yes/No. */
export function useStatText() {
  const { t } = useLingui();
  return (field: StatField, value: StatValue) =>
    field.type === 'bool' ? (value ? t`Yes` : t`No`) : formatStat(field.type, value);
}
