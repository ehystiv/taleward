import { Trans, useLingui } from '@lingui/react/macro';
import { CircleAlert } from 'lucide-react';
import { hint, label, textInput } from '../../components/styles';
import type { DraftField, FieldProblem } from './validation';

/** Problems shown under the group, bounds or default, not in the row itself. */
const DETAIL_PROBLEMS: FieldProblem[] = [
  'boundsNotAllowed',
  'badBound',
  'minAboveMax',
  'badDefault',
  'defaultOutOfRange',
];

export function FieldProblemMessage({ id, problem }: { id: string; problem: FieldProblem }) {
  return (
    <p id={id} role="alert" className="mt-1 flex items-center gap-1 text-xs text-danger">
      <CircleAlert aria-hidden="true" size={12} />
      {problem === 'emptyKey' && <Trans>Key is required.</Trans>}
      {problem === 'badKey' && <Trans>Use only letters, digits and _.</Trans>}
      {problem === 'duplicateKey' && <Trans>Key already used.</Trans>}
      {problem === 'duplicateRole' && <Trans>Another field already has this role.</Trans>}
      {problem === 'unknownGroup' && <Trans>This group no longer exists.</Trans>}
      {problem === 'boundsNotAllowed' && <Trans>Min and Max are for number types only.</Trans>}
      {problem === 'badBound' && <Trans>Min and Max must be whole numbers.</Trans>}
      {problem === 'minAboveMax' && <Trans>Min must not exceed max.</Trans>}
      {problem === 'badDefault' && <Trans>The default does not fit the type.</Trans>}
      {problem === 'defaultOutOfRange' && <Trans>The default must be between min and max.</Trans>}
    </p>
  );
}

interface FieldDetailsProps {
  field: DraftField;
  problem: FieldProblem | undefined;
  onChange: (changes: Partial<DraftField>) => void;
}

/** Default, bounds and help text of one field. */
export function FieldDetails({ field, problem, onChange }: FieldDetailsProps) {
  const { t } = useLingui();
  const numeric = field.type === 'number' || field.type === 'modifier';
  const detailProblem = problem && DETAIL_PROBLEMS.includes(problem) ? problem : undefined;
  const errorId = `error-details-${field.uid}`;
  const onDefault = detailProblem === 'badDefault' || detailProblem === 'defaultOutOfRange';
  const onBounds = detailProblem !== undefined && !onDefault;
  const invalid = onDefault ? true : undefined;
  const described = onDefault ? errorId : undefined;
  const bounds = onBounds ? { invalid: true as const, describedBy: errorId } : undefined;

  return (
    <div className="grid gap-3 min-[760px]:grid-cols-[140px_110px_110px_minmax(0,1fr)]">
      <div className="grid content-start gap-1">
        <label className={label} htmlFor={`default-${field.uid}`}>
          <Trans>Default</Trans>
        </label>
        {field.type === 'bool' ? (
          <span className="flex items-center gap-2 pt-1.5 text-sm">
            <input
              id={`default-${field.uid}`}
              type="checkbox"
              className="size-4 accent-gold"
              checked={field.default === 'true'}
              aria-invalid={invalid}
              aria-describedby={described}
              onChange={(e) => onChange({ default: e.target.checked ? 'true' : '' })}
            />
            <Trans>Checked for new NPCs</Trans>
          </span>
        ) : (
          <input
            id={`default-${field.uid}`}
            className={`${textInput} font-num`}
            value={field.default ?? ''}
            placeholder={field.type === 'dice' ? t`2d6+3` : undefined}
            aria-invalid={invalid}
            aria-describedby={described}
            onChange={(e) => onChange({ default: e.target.value })}
          />
        )}
      </div>
      <Bound field={field} name="min" numeric={numeric} error={bounds} onChange={onChange} />
      <Bound field={field} name="max" numeric={numeric} error={bounds} onChange={onChange} />
      <div className="grid content-start gap-1">
        <label className={label} htmlFor={`help-${field.uid}`}>
          <Trans>Help text</Trans>
        </label>
        <input
          id={`help-${field.uid}`}
          className={textInput}
          value={field.help ?? ''}
          maxLength={120}
          placeholder={t`One short line shown next to the field`}
          onChange={(e) => onChange({ help: e.target.value })}
        />
      </div>
      {detailProblem && (
        <div className="min-[760px]:col-span-4">
          <FieldProblemMessage id={errorId} problem={detailProblem} />
        </div>
      )}
    </div>
  );
}

interface BoundProps {
  field: DraftField;
  name: 'min' | 'max';
  numeric: boolean;
  error: { invalid: true; describedBy: string } | undefined;
  onChange: (changes: Partial<DraftField>) => void;
}

function Bound({ field, name, numeric, error, onChange }: BoundProps) {
  const id = `${name}-${field.uid}`;
  const text = name === 'min' ? <Trans>Min</Trans> : <Trans>Max</Trans>;
  if (!numeric) {
    return (
      <div className="grid content-start gap-1">
        <span className={label}>{text}</span>
        <span className={hint}>
          <Trans>Number types only</Trans>
        </span>
      </div>
    );
  }
  return (
    <div className="grid content-start gap-1">
      <label className={label} htmlFor={id}>
        {text}
      </label>
      <input
        id={id}
        className={`${textInput} font-num`}
        value={field[name] ?? ''}
        aria-invalid={error?.invalid}
        aria-describedby={error?.describedBy}
        onChange={(e) => onChange({ [name]: e.target.value })}
      />
    </div>
  );
}
