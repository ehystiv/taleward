import { useLingui } from '@lingui/react/macro';
import { AlertCircle, Info } from 'lucide-react';
import { Tooltip } from 'radix-ui';
import type { StatField, StatValue } from '../../bindings';
import { label, textInput } from '../../components/styles';
import { ComputedStat } from './ComputedStat';
import { ErrorMark } from './ErrorMark';
import { parseStatInput, statInputText, type FieldGroup, type StatError } from './stats';

export type StatEdits = Record<string, string | boolean>;

interface StatFieldSectionsProps {
  sections: FieldGroup[];
  stats: Record<string, StatValue>;
  edits: StatEdits;
  onEdit: (key: string, value: string | boolean) => void;
  /** Keys of fields flagged as having an error elsewhere (the system editor). */
  flagged?: ReadonlySet<string>;
  /** The core is still computing, so computed values may be stale. */
  checking?: boolean;
}

const typeHint = 'font-num text-[0.625rem] normal-case tracking-normal text-text-muted';

/** The allowed range of a number field, or null when it has none. */
function rangeHintText({ type, min, max }: StatField) {
  const numeric = type === 'number' || type === 'modifier';
  if (!numeric || (min == null && max == null)) return null;
  if (min != null && max != null) return `${min}–${max}`;
  return min != null ? `≥ ${min}` : `≤ ${max}`;
}

function placeholderText(field: StatField, dice: string) {
  if (field.type === 'dice') return dice;
  return field.type === 'modifier' && field.min == null && field.max == null ? '+2' : undefined;
}

function useErrorText() {
  const { t } = useLingui();
  return (error: StatError, { min, max }: StatField) => {
    switch (error) {
      case 'dice':
        return t`Use dice notation like 2d6+3.`;
      case 'modifier':
        return t`Enter a whole number, like +2 or -1.`;
      case 'range':
        if (min != null && max != null) return t`Enter a value between ${min} and ${max}.`;
        return min != null
          ? t`Enter a value of at least ${min}.`
          : t`Enter a value of at most ${max}.`;
      default:
        return t`Enter a whole number.`;
    }
  };
}

function HelpTip({ fieldLabel, help }: { fieldLabel: string; help: string }) {
  const { t } = useLingui();
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>
        <button
          type="button"
          className="inline-grid size-5 place-items-center rounded-sm text-text-muted hover:text-gold-light"
        >
          <Info aria-hidden="true" size={14} />
          <span className="sr-only">{t`About ${fieldLabel}`}</span>
        </button>
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content
          sideOffset={4}
          className="z-50 max-w-64 rounded-sm border border-border-subtle bg-surface-modal px-3 py-2 text-sm text-text"
        >
          {help}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

function StatInput({
  field,
  stats,
  edits,
  onEdit,
  flagged,
  checking,
}: { field: StatField; flagged: boolean; checking: boolean } & Pick<
  StatFieldSectionsProps,
  'stats' | 'edits' | 'onEdit'
>) {
  const { t } = useLingui();
  const errorText = useErrorText();
  const id = `stat-${field.key}`;
  const stored = stats[field.key];

  if (field.formula)
    return <ComputedStat field={field} value={stored} flagged={flagged} checking={checking} />;

  if (field.type === 'bool') {
    const checked = field.key in edits ? edits[field.key] === true : stored === true;
    return (
      <div className="flex items-center gap-2">
        <input
          id={id}
          type="checkbox"
          checked={checked}
          onChange={(e) => onEdit(field.key, e.target.checked)}
        />
        <label htmlFor={id}>
          {field.label}
          {flagged && <ErrorMark />}
        </label>
        {field.help && <HelpTip fieldLabel={field.label} help={field.help} />}
      </div>
    );
  }

  const text = field.key in edits ? String(edits[field.key]) : statInputText(field.type, stored);
  const parsed = parseStatInput(field.type, text, field);
  const error = parsed.ok ? null : errorText(parsed.error, field);
  const rangeHint = rangeHintText(field);
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <div className="flex items-center gap-1">
        <label htmlFor={id} className={label}>
          {field.label} {rangeHint && <span className={typeHint}>{rangeHint}</span>}
          {flagged && <ErrorMark />}
        </label>
        {field.help && <HelpTip fieldLabel={field.label} help={field.help} />}
      </div>
      <input
        id={id}
        className={`${textInput} ${field.type === 'text' ? '' : 'font-num'} ${flagged ? 'border-dashed border-danger!' : ''}`}
        value={text}
        inputMode={field.type === 'text' || field.type === 'dice' ? 'text' : 'numeric'}
        autoComplete="off"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        placeholder={placeholderText(field, t`2d6+3`)}
        onChange={(e) => onEdit(field.key, e.target.value)}
      />
      {error && (
        <p id={`${id}-error`} role="alert" className="flex items-center gap-1 text-sm text-danger">
          <AlertCircle aria-hidden="true" size={14} />
          {error}
        </p>
      )}
    </div>
  );
}

/** The stat form sections: one fieldset per group, ungrouped fields last. Needs a Tooltip.Provider. */
export function StatFieldSections({
  sections,
  stats,
  edits,
  onEdit,
  flagged,
  checking = false,
}: StatFieldSectionsProps) {
  const { t } = useLingui();
  return sections.map(({ id, group: groupLabel, fields }) => (
    <fieldset key={id ?? ''} className="m-0 flex flex-col gap-3 border-0 p-0">
      <legend className={groupLabel ? `${label} mb-1 p-0` : 'sr-only'}>
        {groupLabel ?? t`Other stats`}
      </legend>
      <div
        className={
          groupLabel
            ? 'grid grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-3'
            : 'flex flex-col gap-3'
        }
      >
        {fields.map((field) => (
          <StatInput
            key={field.key}
            field={field}
            stats={stats}
            edits={edits}
            onEdit={onEdit}
            flagged={flagged?.has(field.key) ?? false}
            checking={checking}
          />
        ))}
      </div>
    </fieldset>
  ));
}
