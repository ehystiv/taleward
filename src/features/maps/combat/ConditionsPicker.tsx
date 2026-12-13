import { useLingui } from '@lingui/react/macro';
import { Activity } from 'lucide-react';
import { Popover } from 'radix-ui';
import { useState, type ReactNode } from 'react';
import type { TokenCondition } from '../../../bindings';
import { ghostButton, label, textInput } from '../../../components/styles';
import { useCampaignSystem } from '../../npcs/api';
import { customKey, describeCondition } from './helpers';

const isCustom = (key: string) => key.startsWith('custom:');

interface ConditionsPickerProps {
  /** Who the conditions belong to. */
  name: string;
  conditions: TokenCondition[];
  /** Called with the full list on every change. */
  onChange: (conditions: TokenCondition[]) => void;
  /** The element the popover opens from. */
  children: ReactNode;
  /** Open on mount, for the token menu; `onClose` then unmounts it. */
  defaultOpen?: boolean;
  onClose?: () => void;
}

/** Popover to toggle a token's conditions, with an optional duration in rounds. */
export function ConditionsPicker({
  name,
  conditions,
  onChange,
  children,
  defaultOpen,
  onClose,
}: ConditionsPickerProps) {
  const { t } = useLingui();
  const system = useCampaignSystem().data?.conditions ?? [];
  const [list, setList] = useState(conditions);
  const [custom, setCustom] = useState('');

  const update = (next: TokenCondition[]) => {
    setList(next);
    onChange(next);
  };
  const toggle = (condition: TokenCondition) =>
    update(
      list.some((c) => c.key === condition.key)
        ? list.filter((c) => c.key !== condition.key)
        : [...list, condition],
    );
  const setRounds = (key: string, text: string) => {
    const rounds = Number.parseInt(text, 10);
    update(list.map((c) => (c.key === key ? { ...c, rounds: rounds > 0 ? rounds : null } : c)));
  };
  const addCustom = () => {
    const key = customKey(custom);
    if (key && !list.some((c) => c.key === key)) {
      update([...list, { key, label: custom.trim(), rounds: null }]);
    }
    setCustom('');
  };

  // System conditions first, then the custom ones this token already carries.
  const options = [
    ...system.map(({ key, label }) => ({ key, label })),
    ...list
      .filter((c) => !system.some((s) => s.key === c.key))
      .map(({ key, label }) => ({ key, label: label ?? key })),
  ];

  return (
    <Popover.Root defaultOpen={defaultOpen} onOpenChange={(open) => !open && onClose?.()}>
      <Popover.Trigger asChild>{children}</Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          aria-label={t`Conditions of ${name}`}
          align="start"
          className="z-30 flex w-80 flex-col gap-3 rounded-sm border border-gold/40 bg-surface-modal p-3 shadow-2xl"
        >
          <div className="flex items-center gap-2 font-display text-gold">
            <Activity aria-hidden="true" size={16} />
            {t`Conditions · ${name}`}
          </div>
          <div className="grid grid-cols-2 gap-2">
            {options.map(({ key, label: text }) => {
              const active = list.find((c) => c.key === key);
              const { color } = describeCondition({ key, label: text, rounds: null }, system);
              return (
                <div key={key} className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-pressed={!!active}
                    className="min-w-0 flex-1 rounded-sm border px-2 py-1 text-left text-sm leading-tight break-words"
                    style={{
                      borderColor: color,
                      background: active
                        ? `color-mix(in srgb, ${color} 25%, transparent)`
                        : undefined,
                    }}
                    onClick={() =>
                      toggle(active ?? { key, label: isCustom(key) ? text : null, rounds: null })
                    }
                  >
                    {text}
                  </button>
                  {active && (
                    <input
                      type="number"
                      min={1}
                      aria-label={t`Rounds of ${text}`}
                      title={t`Rounds`}
                      placeholder="—"
                      defaultValue={active.rounds ?? ''}
                      className={`${textInput} w-14 px-1 py-1 text-center font-mono`}
                      onChange={(e) => setRounds(key, e.target.value)}
                    />
                  )}
                </div>
              );
            })}
          </div>
          <form
            className="flex flex-col gap-1"
            onSubmit={(e) => {
              e.preventDefault();
              addCustom();
            }}
          >
            <label htmlFor="custom-condition" className={label}>
              {t`Custom condition`}
            </label>
            <div className="flex gap-2">
              <input
                id="custom-condition"
                className={textInput}
                value={custom}
                placeholder={t`e.g. Hasted`}
                onChange={(e) => setCustom(e.target.value)}
              />
              <button type="submit" className={ghostButton}>
                {t`Add`}
              </button>
            </div>
          </form>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
