import { useLingui } from '@lingui/react/macro';
import { ArrowRightFromLine, Check, ExternalLink } from 'lucide-react';
import { useRef, useState } from 'react';
import type { GuidedStepView_Serialize } from '../../bindings';
import { goldButton, ghostButton, label, textInput } from '../../components/styles';
import { useOpenEntity } from '../entities/useOpenEntity';
import { useSaveGuidedStep, useTransferStep } from './api';
import { useAutosave } from '../entities/autosave';
import { SaveStatus } from './SaveStatus';
import { roomTitle, steps, toStep, toValues, type FieldDef, type Values } from './stepContent';

interface StepPanelProps {
  /** Position in the path, 0 to 6. */
  index: number;
  view: GuidedStepView_Serialize;
}

/** One step: tip, fields, suggestion chips and Transfer. Remount it to start from new values. */
export function StepPanel({ index, view }: StepPanelProps) {
  const { t, i18n } = useLingui();
  const def = steps[index]!;
  const [values, setValues] = useState<Values>(() => toValues(view.data));
  const { status, schedule, flush } = useAutosave(`guided-${index}`, useSaveGuidedStep(index));
  const transfer = useTransferStep();
  const transferring = useRef(false);
  const mainField = useRef<HTMLElement | null>(null);
  const open = useOpenEntity();

  function setMainField(el: HTMLElement | null) {
    mainField.current = el;
  }

  function change(id: string, value: string) {
    const next = { ...values, [id]: value };
    setValues(next);
    schedule(toStep(def.id, next));
  }

  function addChip(text: string) {
    const current = values[def.main] ?? '';
    change(def.main, current ? `${current}\n${text}` : text);
    mainField.current?.focus();
  }

  async function runTransfer() {
    if (transferring.current) return;
    transferring.current = true;
    try {
      // The core transfers what is stored, so the latest edits must be saved first.
      if (!(await flush())) return;
      await transfer.mutateAsync({
        step: index + 1,
        roomNames: [
          i18n._(roomTitle(1)),
          i18n._(roomTitle(2)),
          i18n._(roomTitle(3)),
          i18n._(roomTitle(4)),
          i18n._(roomTitle(5)),
        ],
      });
    } catch {
      // The mutation already showed the error.
    } finally {
      transferring.current = false;
    }
  }

  const ready = view.canTransfer && def.required.every((id) => values[id]?.trim());

  const renderField = (field: FieldDef) => {
    const props = {
      value: values[field.id] ?? '',
      'aria-required': def.required.includes(field.id) || undefined,
      onChange: (e: { target: { value: string } }) => change(field.id, e.target.value),
      className: textInput,
      ref: field.id === def.main ? setMainField : undefined,
    };
    return (
      <label key={field.id} className="grid gap-1">
        <span
          className={`${label} ${def.required.includes(field.id) ? "after:text-gold after:content-['_*']" : ''}`}
        >
          {i18n._(field.label)}
        </span>
        {field.multiline ? <textarea rows={3} {...props} /> : <input type="text" {...props} />}
      </label>
    );
  };

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <p className="font-num text-xs text-text-muted">{t`Step ${index + 1} of 7`}</p>
      <h3 className="text-lg text-gold-light">{i18n._(def.title)}</h3>
      <p className="italic text-text-secondary">{i18n._(def.tip)}</p>
      {def.groups.map((group, i) => {
        const fields = group.fields.map(renderField);
        if (!group.title)
          return (
            <div key={i} className="grid gap-3">
              {fields}
            </div>
          );
        return (
          <fieldset key={i} className="grid gap-3 rounded-sm border border-border-faint p-3">
            <legend className={`${label} px-1`}>{i18n._(group.title)}</legend>
            {group.hint && <p className="text-sm text-text-muted">{i18n._(group.hint)}</p>}
            {fields}
          </fieldset>
        );
      })}
      <p className="text-sm text-text-muted">{t`Click a suggestion to add it:`}</p>
      <ul aria-label={t`Suggestions`} className="-mt-2 flex flex-wrap gap-2">
        {def.chips.map((chip) => (
          <li key={chip.id}>
            <button
              type="button"
              className="rounded-md border border-border-subtle px-3 py-1.5 text-left text-sm text-text-secondary hover:border-gold hover:text-gold-light"
              onClick={() => addChip(i18n._(chip))}
            >
              {i18n._(chip)}
            </button>
          </li>
        ))}
      </ul>
      <SaveStatus status={status} />
      {view.created.length > 0 ? (
        <ul className="grid gap-2">
          {view.created.map((entity) => (
            <li key={entity.id} className="flex items-center gap-2">
              <Check aria-hidden="true" size={16} className="shrink-0 text-gold" />
              <span className="min-w-0 flex-1 break-words">{t`Transferred to ${entity.name}`}</span>
              <button
                type="button"
                className={ghostButton}
                aria-label={t`Open ${entity.name}`}
                onClick={() => open(entity)}
              >
                <ExternalLink aria-hidden="true" size={16} />
                {t`Open`}
              </button>
            </li>
          ))}
          <li className="text-sm text-text-muted">{t`Further edits here do not change the created entries.`}</li>
        </ul>
      ) : (
        <div className="flex flex-col items-start gap-2">
          <button
            type="button"
            className={goldButton}
            disabled={!ready}
            title={ready ? undefined : t`Fill in the required fields to transfer.`}
            onClick={runTransfer}
          >
            <ArrowRightFromLine aria-hidden="true" size={16} />
            {t`Transfer`}
          </button>
          {!ready && (
            <p className="text-sm text-text-muted">{t`Fill in the required fields to transfer.`}</p>
          )}
          <p className="text-sm text-text-muted">{i18n._(def.creates)}</p>
        </div>
      )}
    </div>
  );
}
