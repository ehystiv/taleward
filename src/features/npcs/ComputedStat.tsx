import { useLingui } from '@lingui/react/macro';
import type { StatField, StatValue } from '../../bindings';
import { label } from '../../components/styles';
import { ErrorMark } from './ErrorMark';
import { formatStat } from './stats';

interface ComputedStatProps {
  field: StatField;
  value: StatValue | undefined;
  flagged: boolean;
  /** The core is still computing, so the value may be stale. */
  checking: boolean;
}

/** A formula field: shown as a value, never an input, because the core computes it on save. */
export function ComputedStat({ field, value, flagged, checking }: ComputedStatProps) {
  const { t } = useLingui();
  const name = field.label;
  const hintId = `computed-${field.key}-formula`;
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span className={label}>
        {field.label}{' '}
        <span id={hintId} className="font-num text-xs normal-case tracking-normal text-text-muted">
          = {field.formula}
        </span>
        {flagged && <ErrorMark />}
      </span>
      <output
        aria-label={t`${name}, computed`}
        aria-describedby={hintId}
        aria-live="off"
        aria-busy={checking}
        className="font-num rounded-sm border border-dashed border-border-subtle px-2 py-1.5 text-sm text-text-secondary"
      >
        {value === undefined ? '—' : formatStat(field.type, value)}
      </output>
    </div>
  );
}
