import { Trans, useLingui } from '@lingui/react/macro';
import { hint, label, textInput } from '../../components/styles';
import { formulaChanges } from './draftSystem';
import { computedHintId, FormulaField, FormulaProblemMessage, ProblemLine } from './FormulaField';
import type { DraftField, FieldProblem, RowProblems } from './validation';

const KEY_PROBLEMS: FieldProblem[] = ['emptyKey', 'badKey', 'duplicateKey'];

/** Problems shown under the group, bounds or default, not in the row itself. */
const DETAIL_PROBLEMS: FieldProblem[] = [
  'formulaNotAllowed',
  'boundsNotAllowed',
  'badBound',
  'minAboveMax',
  'badDefault',
  'defaultOutOfRange',
];

export function FieldProblemMessage({ id, problem }: { id: string; problem: FieldProblem }) {
  if (problem === 'formulaNotAllowed') {
    return <FormulaProblemMessage id={id} problem={{ kind: 'NotAllowed' }} />;
  }
  return (
    <ProblemLine id={id}>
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
    </ProblemLine>
  );
}

interface FieldDetailsProps {
  field: DraftField;
  problems: RowProblems;
  onChange: (changes: Partial<DraftField>) => void;
}

const ids = (...list: (string | false | undefined)[]) =>
  list.filter(Boolean).join(' ') || undefined;

/** Default, bounds and help text of one field. */
export function FieldDetails({ field, problems, onChange }: FieldDetailsProps) {
  const { t } = useLingui();
  const numeric = field.type === 'number' || field.type === 'modifier';
  const { field: problem, formula: formulaProblem, checking } = problems;
  const detailProblem = problem && DETAIL_PROBLEMS.includes(problem) ? problem : undefined;
  const computed = numeric && !!field.formula?.trim();
  const errorId = `error-details-${field.uid}`;
  const keyProblem = problem && KEY_PROBLEMS.includes(problem) ? problem : undefined;
  const keyErrorId = `error-key-${field.uid}`;
  const onDefault = detailProblem === 'badDefault' || detailProblem === 'defaultOutOfRange';
  const onFormula = detailProblem === 'formulaNotAllowed';
  const onBounds = detailProblem !== undefined && !onDefault && !onFormula;
  const hintId = computed && computedHintId(field.uid);
  const defaultInvalid = onDefault ? true : undefined;
  const defaultDescribedBy = ids(hintId, onDefault && errorId);
  const boundsInvalid = onBounds ? true : undefined;
  const boundsDescribedBy = ids(hintId, onBounds && errorId);

  return (
    <div className="grid gap-3 @[560px]:grid-cols-[140px_110px_110px_minmax(0,1fr)]">
      <div className="grid content-start gap-1 @[560px]:col-span-4">
        <label className={label} htmlFor={`key-${field.uid}`}>
          <Trans>Key</Trans>
        </label>
        <input
          id={`key-${field.uid}`}
          className={`${textInput} max-w-xs font-num`}
          value={field.key}
          aria-invalid={keyProblem ? true : undefined}
          aria-describedby={keyProblem ? keyErrorId : undefined}
          onChange={(e) => onChange({ key: e.target.value, keyTouched: true })}
        />
        <span className={hint}>
          <Trans>Identifier used in formulas.</Trans>
        </span>
        {keyProblem && <FieldProblemMessage id={keyErrorId} problem={keyProblem} />}
      </div>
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
              disabled={computed}
              aria-invalid={defaultInvalid}
              aria-describedby={defaultDescribedBy}
              onChange={(e) => onChange({ default: e.target.checked ? 'true' : '' })}
            />
            <Trans>Checked for new NPCs</Trans>
          </span>
        ) : (
          <input
            id={`default-${field.uid}`}
            className={`${textInput} font-num`}
            value={field.default ?? ''}
            disabled={computed}
            placeholder={field.type === 'dice' ? t`2d6+3` : undefined}
            aria-invalid={defaultInvalid}
            aria-describedby={defaultDescribedBy}
            onChange={(e) => onChange({ default: e.target.value })}
          />
        )}
      </div>
      <Bound
        field={field}
        name="min"
        numeric={numeric}
        computed={computed}
        invalid={boundsInvalid}
        describedBy={boundsDescribedBy}
        onChange={onChange}
      />
      <Bound
        field={field}
        name="max"
        numeric={numeric}
        computed={computed}
        invalid={boundsInvalid}
        describedBy={boundsDescribedBy}
        onChange={onChange}
      />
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
      {numeric && (
        <FormulaField
          uid={field.uid}
          value={field.formula ?? ''}
          problem={onFormula ? undefined : formulaProblem}
          checking={!!checking}
          onChange={(formula) => onChange(formulaChanges(formula))}
        />
      )}
      {detailProblem && (
        <div className="@[560px]:col-span-4">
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
  computed: boolean;
  invalid: true | undefined;
  describedBy: string | undefined;
  onChange: (changes: Partial<DraftField>) => void;
}

function Bound({ field, name, numeric, computed, invalid, describedBy, onChange }: BoundProps) {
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
        disabled={computed}
        aria-invalid={invalid}
        aria-describedby={describedBy}
        onChange={(e) => onChange({ [name]: e.target.value })}
      />
    </div>
  );
}
