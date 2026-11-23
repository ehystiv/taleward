import { Trans, useLingui } from '@lingui/react/macro';
import { ArrowDown, ArrowUp, CircleAlert, Plus, X } from 'lucide-react';
import { ColorSwatches } from '../../components/section/ColorSwatches';
import { ghostButton, hint, iconButton } from '../../components/styles';
import { slugify, type ConditionProblem, type DraftCondition } from './validation';

const input =
  'w-full min-w-0 rounded-sm border border-border-subtle bg-surface-inset px-2 py-1.5 text-sm text-text focus:border-gold focus:outline-none aria-invalid:border-danger';

let nextUid = 0;
const newConditionUid = () => `condition-${++nextUid}`;

export const newCondition = (
  changes: Partial<DraftCondition> = {},
  keyTouched = true,
): DraftCondition => ({
  uid: newConditionUid(),
  label: '',
  key: '',
  color: 'amber',
  keyTouched,
  ...changes,
});

interface ConditionsEditorProps {
  conditions: DraftCondition[];
  problems: Map<string, ConditionProblem>;
  onChange: (conditions: DraftCondition[]) => void;
}

/** Status conditions tokens can carry: label, key and color per row, reorderable. */
export function ConditionsEditor({ conditions, problems, onChange }: ConditionsEditorProps) {
  const patch = (uid: string, changes: Partial<DraftCondition>) =>
    onChange(conditions.map((c) => (c.uid === uid ? { ...c, ...changes } : c)));
  const move = (index: number, to: number) => {
    const next = conditions.filter((_, i) => i !== index);
    next.splice(to, 0, conditions[index]!);
    onChange(next);
  };

  return (
    <section aria-labelledby="conditions-title" className="flex flex-col gap-3">
      <h2 id="conditions-title" className="text-lg">
        <Trans>Conditions</Trans>
      </h2>
      <p className={hint}>
        <Trans>Statuses a token can carry in combat, such as Stunned. Labels only, no rules.</Trans>
      </p>
      <ul className="flex flex-col gap-3">
        {conditions.map((c, i) => (
          <ConditionRow
            key={c.uid}
            condition={c}
            problem={problems.get(c.uid)}
            first={i === 0}
            last={i === conditions.length - 1}
            onChange={(changes) => patch(c.uid, changes)}
            onMove={(to) => move(i, i + to)}
            onRemove={() => onChange(conditions.filter((x) => x.uid !== c.uid))}
          />
        ))}
      </ul>
      <button
        type="button"
        className={`${ghostButton} self-start`}
        onClick={() => onChange([...conditions, newCondition({}, false)])}
      >
        <Plus aria-hidden="true" size={15} />
        <Trans>Add condition</Trans>
      </button>
    </section>
  );
}

interface ConditionRowProps {
  condition: DraftCondition;
  problem: ConditionProblem | undefined;
  first: boolean;
  last: boolean;
  onChange: (changes: Partial<DraftCondition>) => void;
  onMove: (delta: -1 | 1) => void;
  onRemove: () => void;
}

function ConditionRow({
  condition,
  problem,
  first,
  last,
  onChange,
  onMove,
  onRemove,
}: ConditionRowProps) {
  const { t } = useLingui();
  const name = condition.label || condition.key;
  const errorId = `error-${condition.uid}`;
  const labelProblem = problem === 'emptyLabel';
  const keyProblem = problem !== undefined && !labelProblem;

  return (
    <li className="flex flex-wrap items-start gap-3 rounded-sm border border-border-faint p-3">
      <div className="flex min-w-40 flex-1 flex-col gap-1">
        <input
          aria-label={t`Condition label`}
          className={input}
          value={condition.label}
          aria-invalid={labelProblem || undefined}
          aria-describedby={labelProblem ? errorId : undefined}
          onChange={(e) =>
            onChange({
              label: e.target.value,
              ...(condition.keyTouched ? {} : { key: slugify(e.target.value) }),
            })
          }
        />
        {labelProblem && <Problem id={errorId} problem={problem} />}
      </div>
      <div className="flex min-w-40 flex-1 flex-col gap-1">
        <input
          aria-label={t`Condition key`}
          className={`${input} font-num text-xs`}
          value={condition.key}
          aria-invalid={keyProblem || undefined}
          aria-describedby={keyProblem ? errorId : undefined}
          onChange={(e) => onChange({ key: e.target.value, keyTouched: true })}
        />
        {keyProblem && <Problem id={errorId} problem={problem} />}
      </div>
      <ColorSwatches
        name={`condition-color-${condition.uid}`}
        value={condition.color}
        onChange={(color) => onChange({ color })}
      />
      <div className="flex items-center">
        <button
          type="button"
          className={iconButton}
          aria-label={t`Move ${name} up`}
          disabled={first}
          onClick={() => onMove(-1)}
        >
          <ArrowUp aria-hidden="true" size={16} />
        </button>
        <button
          type="button"
          className={iconButton}
          aria-label={t`Move ${name} down`}
          disabled={last}
          onClick={() => onMove(1)}
        >
          <ArrowDown aria-hidden="true" size={16} />
        </button>
        <button
          type="button"
          className={iconButton}
          aria-label={t`Remove condition ${name}`}
          onClick={onRemove}
        >
          <X aria-hidden="true" size={16} />
        </button>
      </div>
    </li>
  );
}

function Problem({ id, problem }: { id: string; problem: ConditionProblem }) {
  return (
    <p id={id} role="alert" className="flex items-center gap-1 text-xs text-danger">
      <CircleAlert aria-hidden="true" size={12} />
      {problem === 'emptyLabel' && <Trans>Label is required.</Trans>}
      {problem === 'emptyKey' && <Trans>Key is required.</Trans>}
      {problem === 'badKey' && <Trans>Use only lowercase letters, digits, - and _.</Trans>}
      {problem === 'duplicateKey' && <Trans>Key already used.</Trans>}
    </p>
  );
}
