import { useLingui } from '@lingui/react/macro';
import { useNavigate } from '@tanstack/react-router';
import { AlertCircle, Info, LayoutTemplate, WandSparkles, X } from 'lucide-react';
import { Tooltip } from 'radix-ui';
import type { GameSystem, StatField, StatValue } from '../../bindings';
import { label, textInput } from '../../components/styles';
import { groupFields, parseStatInput, statInputText, type StatError } from './stats';

export type StatEdits = Record<string, string | boolean>;

interface NpcStatFieldsProps {
  system: GameSystem;
  stats: Record<string, StatValue>;
  edits: StatEdits;
  onEdit: (key: string, value: string | boolean) => void;
  /** Stored keys outside the system, with those already marked for removal. */
  others: string[];
  onRemoveOther: (key: string) => void;
  /** A new NPC whose values were prefilled from field defaults. */
  prefilled?: boolean;
}

const typeHint = 'font-num text-[0.625rem] normal-case tracking-normal text-text-muted';

/** The type, with the allowed range of number types when the field has one. */
function typeHintText({ type, min, max }: StatField) {
  const numeric = type === 'number' || type === 'modifier';
  if (!numeric || (min == null && max == null)) return type;
  if (min != null && max != null) return `${type} · ${min}–${max}`;
  return min != null ? `${type} · ≥ ${min}` : `${type} · ≤ ${max}`;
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
          aria-label={t`About ${fieldLabel}`}
          className="inline-grid size-5 place-items-center rounded-sm text-text-muted hover:text-gold-light"
        >
          <Info aria-hidden="true" size={14} />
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
        {field.help && <HelpTip fieldLabel={field.label} help={field.help} />}
      </div>
    );
  }

  const text = field.key in edits ? String(edits[field.key]) : statInputText(field.type, stored);
  const parsed = parseStatInput(field.type, text, field);
  const error = parsed.ok ? null : errorText(parsed.error, field);
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <div className="flex items-center gap-1">
        <label htmlFor={id} className={label}>
          {field.label} <span className={typeHint}>{typeHintText(field)}</span>
        </label>
        {field.help && <HelpTip fieldLabel={field.label} help={field.help} />}
      </div>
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
  prefilled,
}: NpcStatFieldsProps) {
  const { t } = useLingui();
  const navigate = useNavigate();
  const sections = groupFields(system, system.fields);
  return (
    <Tooltip.Provider>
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
      {prefilled && (
        <p className="flex items-start gap-2 text-sm text-text-muted">
          <WandSparkles aria-hidden="true" size={14} className="mt-1 shrink-0 text-gold" />
          {t`Starting values come from the defaults of ${system.name}. Change any you like.`}
        </p>
      )}
      {sections.map(({ group: groupLabel, fields }) => (
        <fieldset key={groupLabel ?? ''} className="m-0 flex flex-col gap-3 border-0 p-0">
          <legend className={groupLabel ? `${label} mb-1 p-0` : 'sr-only'}>
            {groupLabel ?? t`Other stats`}
          </legend>
          <div className={groupLabel ? 'grid grid-cols-2 gap-3' : 'flex flex-col gap-3'}>
            {fields.map((field) => (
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
    </Tooltip.Provider>
  );
}
