import { useLingui } from '@lingui/react/macro';
import { useState } from 'react';
import type { Rarity } from '../../bindings';
import type { TypeForm } from '../../components/section/EntityForm';
import { label, textInput } from '../../components/styles';
import type { Entity } from '../entities/types';
import {
  amountText,
  bonusText,
  emptyItemData,
  itemDataOf,
  parseAmount,
  parseBonus,
  rarities,
} from './itemData';
import { useCurrency } from './useCurrency';
import { useRarityLabels } from './useRarityLabels';

/** Everything the form edits, as typed text. */
interface Draft {
  rarity: Rarity | null;
  value: string;
  weight: string;
  attack: string;
  range: string;
  attackBonus: string;
}

type TextKey = Exclude<keyof Draft, 'rarity'>;

function initialDraft(entity: Entity | null): Draft {
  const data = entity ? itemDataOf(entity.data) : emptyItemData;
  return {
    rarity: data.rarity,
    value: amountText(data.value),
    weight: amountText(data.weight),
    attack: data.attack ?? '',
    range: data.range ?? '',
    attackBonus: bonusText(data.attack_bonus),
  };
}

const textOrNull = (text: string) => (text.trim() === '' ? null : text.trim());

/** Item form state for the shared EntityForm: rarity, value, weight and attack fields. */
export function useItemForm(entity: Entity | null): TypeForm {
  const { t } = useLingui();
  const rarityLabels = useRarityLabels();
  const currency = useCurrency();
  const [initial] = useState(() => initialDraft(entity));
  const [draft, setDraft] = useState(initial);
  const patch = (changes: Partial<Draft>) => setDraft((d) => ({ ...d, ...changes }));

  const value = parseAmount(draft.value);
  const weight = parseAmount(draft.weight);
  const bonus = parseBonus(draft.attackBonus);
  const stored = entity ? itemDataOf(entity.data) : emptyItemData;

  const amountError = t`Enter a number of 0 or more.`;
  const bonusError = t`Enter a whole number with a sign, like +2.`;
  const textField = (
    id: string,
    text: string,
    key: TextKey,
    ok = true,
    error = '',
    placeholder?: string,
  ) => (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className={label}>
        {text}
      </label>
      <input
        id={id}
        className={textInput}
        value={draft[key]}
        placeholder={placeholder}
        autoComplete="off"
        aria-invalid={!ok}
        aria-describedby={ok ? undefined : `${id}-error`}
        onChange={(e) => patch({ [key]: e.target.value })}
      />
      {!ok && (
        <span id={`${id}-error`} role="alert" className="text-sm text-danger">
          {error}
        </span>
      )}
    </div>
  );

  return {
    valid: value.ok && weight.ok && bonus.ok,
    dirty: JSON.stringify(draft) !== JSON.stringify(initial),
    value: {
      data: {
        type: 'item',
        rarity: draft.rarity,
        value: value.value,
        weight: weight.value,
        attack: textOrNull(draft.attack),
        range: textOrNull(draft.range),
        attack_bonus: bonus.value,
        in_party_chest: stored.in_party_chest,
      },
      links: entity?.links ?? [],
    },
    fields: (
      <>
        <div className="flex flex-col gap-1">
          <label htmlFor="item-rarity" className={label}>{t`Rarity`}</label>
          <select
            id="item-rarity"
            className={textInput}
            value={draft.rarity ?? ''}
            onChange={(e) => patch({ rarity: (e.target.value || null) as Rarity | null })}
          >
            <option value="">{t`No rarity`}</option>
            {rarities.map((r) => (
              <option key={r} value={r}>
                {rarityLabels[r]}
              </option>
            ))}
          </select>
        </div>
        {textField('item-value', t`Value (${currency})`, 'value', value.ok, amountError)}
        {textField('item-weight', t`Weight`, 'weight', weight.ok, amountError)}
        {textField('item-attack', t`Attack`, 'attack', true, '', t`e.g. 1d8+3 slashing`)}
        {textField('item-range', t`Range`, 'range', true, '', t`e.g. 30 ft`)}
        {textField('item-bonus', t`Attack bonus`, 'attackBonus', bonus.ok, bonusError, t`e.g. +2`)}
      </>
    ),
    extras: null,
  };
}
