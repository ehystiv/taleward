import { useLingui } from '@lingui/react/macro';
import { useNavigate } from '@tanstack/react-router';
import { AlertCircle, LayoutTemplate, X } from 'lucide-react';
import type { GameSystem, StatField, StatValue } from '../../bindings';
import { label, textInput } from '../../components/styles';
import { parseStatInput, statInputText, type StatError } from './stats';

export type StatEdits = Record<string, string | boolean>;

interface NpcStatFieldsProps {
  system: GameSystem;
  stats: Record<string, StatValue>;
  edits: StatEdits;
  onEdit: (key: string, value: string | boolean) => void;
  /** Stored keys outside the system, with those already marked for removal. */
  others: string[];
  onRemoveOther: (key: string) => void;
}

const typeHint = 'font-num text-[0.625rem] normal-case tracking-normal text-text-muted';

function useErrorText() {
  const { t } = useLingui();
  return (error: StatError) =>
    error === 'dice'
      ? t`Use dice notation like 2d6+3.`
      : error === 'modifier'
        ? t`Enter a whole number, like +2 or -1.`
        : t`Enter a whole number.`;
}

function StatInput({
  field,
  stats,
  edits,
  onEdit,
}: { field: StatField } & Pick<NpcStatFieldsProps, 'stats' | 'edits' | 'onEdit'>) {
  const { t } = useLingui();
  const errorText = useErrorText();
  const id = `stat-${field.key}`;
  const stored = stats[field.key];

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
        <label htmlFor={id}>{field.label}</label>
      </div>
    );
  }

  const text = field.key in edits ? String(edits[field.key]) : statInputText(field.type, stored);
  const parsed = parseStatInput(field.type, text);
  const error = parsed.ok ? null : errorText(parsed.error);
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={id} className={label}>
        {field.label} <span className={typeHint}>{field.type}</span>
      </label>
      <input
        id={id}
        className={`${textInput} ${field.type === 'text' ? '' : 'font-num'}`}
        value={text}
        inputMode={field.type === 'text' || field.type === 'dice' ? 'text' : 'numeric'}
        autoComplete="off"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        placeholder={field.type === 'dice' ? t`2d6+3` : undefined}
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

export function NpcStatFields({
  system,
  stats,
  edits,
  onEdit,
  others,
  onRemoveOther,
}: NpcStatFieldsProps) {
  const { t } = useLingui();
  const navigate = useNavigate();
  const groups = [...new Set(system.fields.map((f) => f.group ?? null))];
  return (
    <>
      <div className={`${label} flex items-center gap-2`}>{t`Stats`}</div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-2 rounded-full border border-dashed border-border-subtle px-3 py-0.5 font-num text-xs text-text-secondary">
          <LayoutTemplate aria-hidden="true" size={13} className="text-gold" />
          {t`Game system: ${system.name}`}
        </span>
        <button
          type="button"
          className="text-sm text-gold underline hover:text-gold-light"
          onClick={() => void navigate({ to: '/campaign/settings/systems' })}
        >
          {t`Change in Settings`}
        </button>
      </div>
      {groups.map((group) => (
        <fieldset key={group ?? ''} className="m-0 flex flex-col gap-3 border-0 p-0">
          {group && <legend className={`${label} mb-1 p-0`}>{group}</legend>}
          <div className={group ? 'grid grid-cols-2 gap-3' : 'flex flex-col gap-3'}>
            {system.fields
              .filter((f) => (f.group ?? null) === group)
              .map((field) => (
                <StatInput
                  key={field.key}
                  field={field}
                  stats={stats}
                  edits={edits}
                  onEdit={onEdit}
                />
              ))}
          </div>
        </fieldset>
      ))}
      {others.length > 0 && (
        <fieldset className="m-0 flex flex-col gap-2 border border-dashed border-border-subtle p-3">
          <legend className={`${label} px-1`}>{t`Other fields (${others.length})`}</legend>
          {others.map((key) => (
            <div key={key} className="flex items-center gap-2">
              <span className="font-display text-sm text-text-secondary">{key}</span>
              <span className="font-num">{String(stats[key])}</span>
              <button
                type="button"
                className="ml-auto inline-flex items-center gap-1 text-sm text-text-muted hover:text-danger"
                aria-label={t`Remove ${key}`}
                onClick={() => onRemoveOther(key)}
              >
                <X aria-hidden="true" size={14} />
                {t`Remove`}
              </button>
            </div>
          ))}
        </fieldset>
      )}
    </>
  );
}
