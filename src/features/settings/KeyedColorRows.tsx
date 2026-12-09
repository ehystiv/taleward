import { Trans, useLingui } from '@lingui/react/macro';
import type { ReactNode } from 'react';
import { ArrowDown, ArrowUp, CircleAlert, Plus, X } from 'lucide-react';
import { ColorSwatches } from '../../components/section/ColorSwatches';
import { ghostButton, hint, iconButton } from '../../components/styles';
import { slugify, type DraftKeyedRow, type KeyedRowProblem } from './validation';

const input =
  'w-full min-w-0 rounded-sm border border-border-subtle bg-surface-inset px-2 py-1.5 text-sm text-text focus:border-gold focus:ring-1 focus:ring-gold focus:outline-none aria-invalid:border-danger';

let nextUid = 0;

export const newKeyedRow = (
  changes: Partial<DraftKeyedRow> = {},
  keyTouched = true,
): DraftKeyedRow => ({
  uid: `row-${++nextUid}`,
  label: '',
  key: '',
  color: 'amber',
  keyTouched,
  ...changes,
});

/** The wording of one list; the editors resolve it through Lingui. */
export interface KeyedRowsText {
  title: ReactNode;
  hint: ReactNode;
  empty?: ReactNode;
  add: ReactNode;
  labelField: string;
  keyField: string;
  moveUp: (name: string) => string;
  moveDown: (name: string) => string;
  remove: (name: string) => string;
}

interface KeyedColorRowsProps {
  /** Prefix of the heading id and of the color radio groups. */
  id: string;
  text: KeyedRowsText;
  rows: DraftKeyedRow[];
  problems: Map<string, KeyedRowProblem>;
  onChange: (rows: DraftKeyedRow[]) => void;
}

/** A reorderable list of rows with label, key and color; shared by conditions and rarities. */
export function KeyedColorRows({ id, text, rows, problems, onChange }: KeyedColorRowsProps) {
  const patch = (uid: string, changes: Partial<DraftKeyedRow>) =>
    onChange(rows.map((r) => (r.uid === uid ? { ...r, ...changes } : r)));
  const move = (index: number, to: number) => {
    const next = rows.filter((_, i) => i !== index);
    next.splice(to, 0, rows[index]!);
    onChange(next);
  };

  return (
    <section aria-labelledby={`${id}-title`} className="flex flex-col gap-3">
      <h2 id={`${id}-title`} className="text-lg">
        {text.title}
      </h2>
      <p className={hint}>{text.hint}</p>
      {rows.length === 0 && text.empty && <p className={hint}>{text.empty}</p>}
      <ul className="flex flex-col gap-3">
        {rows.map((r, i) => (
          <Row
            key={r.uid}
            id={id}
            text={text}
            row={r}
            problem={problems.get(r.uid)}
            first={i === 0}
            last={i === rows.length - 1}
            onChange={(changes) => patch(r.uid, changes)}
            onMove={(to) => move(i, i + to)}
            onRemove={() => onChange(rows.filter((x) => x.uid !== r.uid))}
          />
        ))}
      </ul>
      <button
        type="button"
        className={`${ghostButton} self-start`}
        onClick={() => onChange([...rows, newKeyedRow({}, false)])}
      >
        <Plus aria-hidden="true" size={15} />
        {text.add}
      </button>
    </section>
  );
}

interface RowProps {
  id: string;
  text: KeyedRowsText;
  row: DraftKeyedRow;
  problem: KeyedRowProblem | undefined;
  first: boolean;
  last: boolean;
  onChange: (changes: Partial<DraftKeyedRow>) => void;
  onMove: (delta: -1 | 1) => void;
  onRemove: () => void;
}

function Row({ id, text, row, problem, first, last, onChange, onMove, onRemove }: RowProps) {
  const { t } = useLingui();
  const name = row.label || row.key;
  const errorId = `error-${row.uid}`;
  const labelProblem = problem === 'emptyLabel';
  const keyProblem = problem !== undefined && !labelProblem;

  return (
    <li className="flex flex-wrap items-start gap-3 rounded-sm border border-border-faint p-3">
      <div className="flex min-w-40 flex-1 flex-col gap-1">
        <input
          aria-label={text.labelField}
          className={input}
          value={row.label}
          aria-invalid={labelProblem || undefined}
          aria-describedby={labelProblem ? errorId : undefined}
          onChange={(e) =>
            onChange({
              label: e.target.value,
              ...(row.keyTouched ? {} : { key: slugify(e.target.value) }),
            })
          }
        />
        {labelProblem && <Problem id={errorId} problem={problem} />}
      </div>
      <div className="flex min-w-40 flex-1 flex-col gap-1">
        <input
          aria-label={text.keyField}
          className={`${input} font-num text-xs`}
          value={row.key}
          aria-invalid={keyProblem || undefined}
          aria-describedby={keyProblem ? errorId : undefined}
          onChange={(e) => onChange({ key: e.target.value, keyTouched: true })}
        />
        {keyProblem && <Problem id={errorId} problem={problem} />}
      </div>
      <ColorSwatches
        name={`${id}-color-${row.uid}`}
        legend={name ? t`Color of ${name}` : undefined}
        value={row.color}
        onChange={(color) => onChange({ color })}
      />
      <div className="flex items-center">
        <button
          type="button"
          className={iconButton}
          aria-label={text.moveUp(name)}
          disabled={first}
          onClick={() => onMove(-1)}
        >
          <ArrowUp aria-hidden="true" size={16} />
        </button>
        <button
          type="button"
          className={iconButton}
          aria-label={text.moveDown(name)}
          disabled={last}
          onClick={() => onMove(1)}
        >
          <ArrowDown aria-hidden="true" size={16} />
        </button>
        <button
          type="button"
          className={iconButton}
          aria-label={text.remove(name)}
          onClick={onRemove}
        >
          <X aria-hidden="true" size={16} />
        </button>
      </div>
    </li>
  );
}

function Problem({ id, problem }: { id: string; problem: KeyedRowProblem }) {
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
