import { useLingui } from '@lingui/react/macro';
import { ArrowDown, ArrowUp, Plus, X } from 'lucide-react';
import { ghostButton, iconButton, textInput } from '../../components/styles';

export interface Row {
  /** Stable React key; rows are reordered and removed. */
  key: number;
  name: string;
  /** Only for rows that carry a day count (months). */
  days?: number;
}

interface Props {
  rows: Row[];
  onChange: (rows: Row[]) => void;
  nameLabel: (index: number) => string;
  addLabel: string;
  removeLabel: (name: string) => string;
  /** Show a "days" input per row. */
  withDays?: boolean;
}

let nextKey = 1;
export const newRow = (name = '', days?: number): Row => ({ key: nextKey++, name, days });

/** Editable ordered list of named rows with move up/down, remove (one row is always kept) and add. */
export function RowList({ rows, onChange, nameLabel, addLabel, removeLabel, withDays }: Props) {
  const { t } = useLingui();
  const patch = (i: number, change: Partial<Row>) =>
    onChange(rows.map((r, j) => (j === i ? { ...r, ...change } : r)));
  const move = (row: Row, i: number, to: number) => {
    const next = rows.filter((_, j) => j !== i);
    next.splice(to, 0, row);
    onChange(next);
  };

  return (
    <div className="flex flex-col gap-2">
      <ul className="flex flex-col gap-2">
        {rows.map((row, i) => (
          <li key={row.key} className="flex items-center gap-2">
            <span className="w-5 text-right font-num text-xs text-text-muted">{i + 1}</span>
            <input
              value={row.name}
              aria-label={nameLabel(i + 1)}
              onChange={(e) => patch(i, { name: e.target.value })}
              className={textInput}
            />
            {withDays && (
              <input
                type="number"
                min={1}
                value={row.days ?? ''}
                aria-label={t`Days in ${row.name}`}
                onChange={(e) => patch(i, { days: e.target.valueAsNumber || 0 })}
                className={`${textInput} w-20 font-num`}
              />
            )}
            <button
              type="button"
              className={iconButton}
              aria-label={t`Move ${row.name} up`}
              disabled={i === 0}
              onClick={() => move(row, i, i - 1)}
            >
              <ArrowUp aria-hidden="true" size={16} />
            </button>
            <button
              type="button"
              className={iconButton}
              aria-label={t`Move ${row.name} down`}
              disabled={i === rows.length - 1}
              onClick={() => move(row, i, i + 1)}
            >
              <ArrowDown aria-hidden="true" size={16} />
            </button>
            <button
              type="button"
              className={iconButton}
              aria-label={removeLabel(row.name)}
              disabled={rows.length === 1}
              onClick={() => onChange(rows.filter((_, j) => j !== i))}
            >
              <X aria-hidden="true" size={16} />
            </button>
          </li>
        ))}
      </ul>
      <button
        type="button"
        className={`${ghostButton} self-start`}
        onClick={() => onChange([...rows, newRow('', withDays ? 30 : undefined)])}
      >
        <Plus aria-hidden="true" size={16} />
        {addLabel}
      </button>
    </div>
  );
}
