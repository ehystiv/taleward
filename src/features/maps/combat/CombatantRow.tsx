import { useLingui } from '@lingui/react/macro';
import { Copy, Minus, Plus, X } from 'lucide-react';
import { useRef } from 'react';
import type { Combatant_Serialize as Combatant, TokenCondition } from '../../../bindings';
import { iconButton } from '../../../components/styles';
import { useCampaignSystem } from '../../npcs/api';
import { ConditionsPicker } from './ConditionsPicker';
import { alignmentColor, describeCondition, hpBar } from './helpers';

interface CombatantRowProps {
  combatant: Combatant;
  active: boolean;
  onInitiative: (value: number | null) => void;
  /** Negative for damage, positive for healing. */
  onHp: (delta: number) => void;
  onConditions: (conditions: TokenCondition[]) => void;
  onDuplicate: () => void;
  onRemove: () => void;
}

/** One combatant of the initiative panel. */
export function CombatantRow({
  combatant,
  active,
  onInitiative,
  onHp,
  onConditions,
  onDuplicate,
  onRemove,
}: CombatantRowProps) {
  const { t } = useLingui();
  const system = useCampaignSystem().data?.conditions ?? [];
  const amount = useRef<HTMLInputElement>(null);
  const { hp, hpMax, defeated, conditions } = combatant;
  const name = combatant.label ?? combatant.entity?.name ?? t`Token`;
  const bar = hpBar(hp, hpMax);
  const color = alignmentColor[combatant.alignment];

  const apply = (sign: 1 | -1) => {
    const value = Number.parseInt(amount.current?.value ?? '', 10);
    if (!(value > 0)) return;
    onHp(sign * value);
    if (amount.current) amount.current.value = '';
  };

  return (
    <li
      aria-current={active ? 'true' : undefined}
      className={`grid grid-cols-[2.5rem_minmax(0,1fr)] gap-x-3 gap-y-1 rounded-sm border border-l-[3px] bg-surface-inset p-2 ${
        active
          ? 'border-gold bg-gold/10 shadow-[0_0_12px_rgb(208_171_108/0.3)]'
          : 'border-border-faint'
      } ${defeated ? 'opacity-50' : ''}`}
      style={{ borderLeftColor: active ? undefined : color }}
    >
      <div className="row-span-2 flex flex-col items-center gap-1">
        <span
          aria-hidden="true"
          className="grid size-9 place-items-center rounded-full border-2 font-display text-sm"
          style={{ borderColor: color }}
        >
          {name.slice(0, 1).toUpperCase()}
        </span>
      </div>
      <div className="flex items-center gap-2">
        <input
          // Remounts when the core changes the value, so the field never shows a stale one.
          key={combatant.initiative ?? 'none'}
          type="number"
          aria-label={t`Initiative of ${name}`}
          defaultValue={combatant.initiative ?? ''}
          placeholder="–"
          className="w-12 rounded-sm border border-border-subtle bg-surface-deep px-1 text-center font-mono"
          onBlur={(e) => {
            const value = e.currentTarget.valueAsNumber;
            const next = Number.isNaN(value) ? null : Math.round(value);
            if (next !== combatant.initiative) onInitiative(next);
          }}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        />
        <strong className="min-w-0 flex-1 truncate font-display text-sm font-normal" title={name}>
          {name}
        </strong>
        <button
          type="button"
          className={iconButton}
          aria-label={t`Duplicate ${name}`}
          onClick={onDuplicate}
        >
          <Copy aria-hidden="true" size={14} />
        </button>
        <button
          type="button"
          className={iconButton}
          aria-label={t`Remove ${name} from initiative`}
          onClick={onRemove}
        >
          <X aria-hidden="true" size={14} />
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex items-center gap-2 font-mono text-sm">
          <span className="h-1.5 w-12 overflow-hidden rounded-full bg-surface-deep">
            {bar && (
              <span
                className={`block h-full ${bar.low ? 'bg-danger' : 'bg-sec-gear'}`}
                style={{ width: `${bar.percent}%` }}
              />
            )}
          </span>
          {bar ? `${hp}/${hpMax}` : '—'}
        </span>
        <span className="flex items-center">
          <button
            type="button"
            className={iconButton}
            aria-label={t`Damage ${name}`}
            title={t`Damage ${name}`}
            onClick={() => apply(-1)}
          >
            <Minus aria-hidden="true" size={14} />
          </button>
          <input
            ref={amount}
            type="number"
            min={1}
            aria-label={t`Damage or healing for ${name}`}
            className="w-12 rounded-sm border border-border-subtle bg-surface-deep px-1 text-center font-mono"
            onKeyDown={(e) => e.key === 'Enter' && apply(-1)}
          />
          <button
            type="button"
            className={iconButton}
            aria-label={t`Heal ${name}`}
            title={t`Heal ${name}`}
            onClick={() => apply(1)}
          >
            <Plus aria-hidden="true" size={14} />
          </button>
        </span>
        {defeated && (
          <span className="rounded-sm border border-text-muted px-2 text-sm text-text-muted">
            {t`Defeated`}
          </span>
        )}
        {conditions.map((condition) => {
          const chip = describeCondition(condition, system);
          return (
            <span
              key={condition.key}
              className="rounded-sm border px-2 text-sm"
              style={{ borderColor: chip.color, color: chip.color }}
            >
              {chip.label}
              {chip.rounds !== null && <span className="ml-1 font-mono">{chip.rounds}</span>}
            </span>
          );
        })}
        <ConditionsPicker name={name} conditions={conditions} onChange={onConditions}>
          <button
            type="button"
            aria-label={t`Add condition to ${name}`}
            title={t`Add condition`}
            className="inline-flex items-center gap-1 rounded-sm border border-dashed border-border-subtle px-2 text-sm text-text-secondary hover:border-gold"
          >
            <Plus aria-hidden="true" size={12} />
            {conditions.length === 0 && t`Condition`}
          </button>
        </ConditionsPicker>
      </div>
    </li>
  );
}
