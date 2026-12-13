import { Trans, useLingui } from '@lingui/react/macro';
import { CircleAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import type { FormulaProblem } from '../../bindings';
import { hint, label, textInput } from '../../components/styles';

/** The hint that explains why Default, Min and Max of a computed field are disabled. */
export const computedHintId = (uid: string) => `computed-hint-${uid}`;

interface ProblemLineProps {
  id: string;
  /** The text may be stale: the core is checking again. */
  busy?: boolean;
  children: ReactNode;
}

export function ProblemLine({ id, busy, children }: ProblemLineProps) {
  return (
    <p
      id={id}
      role="alert"
      aria-busy={busy}
      className="mt-1 flex items-center gap-1 text-xs text-danger"
    >
      <CircleAlert aria-hidden="true" size={12} />
      {children}
    </p>
  );
}

interface FormulaProblemMessageProps {
  id: string;
  problem: FormulaProblem;
  busy?: boolean;
}

export function FormulaProblemMessage({ id, problem, busy }: FormulaProblemMessageProps) {
  const keys = problem.kind === 'Cycle' ? problem.keys.join(', ') : '';
  const at = problem.kind === 'Syntax' ? problem.at + 1 : 0;
  const max = problem.kind === 'TooLong' ? problem.max : 0;
  const name = 'name' in problem ? problem.name : '';
  return (
    <ProblemLine id={id} busy={busy}>
      {problem.kind === 'Syntax' && <Trans>Check the formula near character {at}.</Trans>}
      {problem.kind === 'TooLong' && <Trans>The formula is longer than {max} characters.</Trans>}
      {problem.kind === 'Cycle' && <Trans>These fields depend on each other: {keys}.</Trans>}
      {problem.kind === 'UnknownFunction' && <Trans>Unknown function {name}.</Trans>}
      {problem.kind === 'WrongArgCount' && <Trans>Wrong number of arguments for {name}.</Trans>}
      {problem.kind === 'UnknownField' && (
        <Trans>Unknown field: {name}. Use the key of another field.</Trans>
      )}
      {problem.kind === 'NotNumeric' && <Trans>{name} is not a number or modifier field.</Trans>}
      {problem.kind === 'NotAllowed' && (
        <Trans>A formula needs a number or modifier field without default, min or max.</Trans>
      )}
    </ProblemLine>
  );
}

interface FormulaFieldProps {
  uid: string;
  value: string;
  /** The problem the core reported, if any. */
  problem: FormulaProblem | undefined;
  checking: boolean;
  onChange: (formula: string) => void;
}

/** The formula input of a number or modifier field. */
export function FormulaField({ uid, value, problem, checking, onChange }: FormulaFieldProps) {
  const { t } = useLingui();
  const errorId = `error-formula-${uid}`;
  return (
    <div className="grid content-start gap-1 min-[760px]:col-span-4">
      <label className={label} htmlFor={`formula-${uid}`}>
        <Trans>Formula</Trans>
      </label>
      <input
        id={`formula-${uid}`}
        className={`${textInput} font-num`}
        value={value}
        placeholder={t`floor((str - 10) / 2)`}
        autoComplete="off"
        maxLength={256}
        aria-invalid={problem ? true : undefined}
        aria-describedby={problem ? errorId : undefined}
        onChange={(e) => onChange(e.target.value)}
      />
      {value.trim() && (
        <span id={computedHintId(uid)} className={hint}>
          <Trans>Computed fields have no default or range</Trans>
        </span>
      )}
      {problem && <FormulaProblemMessage id={errorId} problem={problem} busy={checking} />}
    </div>
  );
}
