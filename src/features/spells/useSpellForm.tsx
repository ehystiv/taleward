import { useLingui } from '@lingui/react/macro';
import { useState } from 'react';
import type { SpellKind } from '../../bindings';
import type { TypeForm } from '../../components/section/EntityForm';
import { label, textInput } from '../../components/styles';
import type { Entity } from '../entities/types';
import { emptySpellData, spellDataOf, spellKinds } from './spellData';
import { useKindLabels } from './useKindLabels';

/** Everything the form edits, as typed text. */
interface Draft {
  kind: SpellKind;
  range: string;
  area: string;
  duration: string;
  damage: string;
  concentration: boolean;
  higherLevels: string;
}

type TextKey = 'range' | 'area' | 'duration' | 'damage';

function initialDraft(entity: Entity | null): Draft {
  const data = entity ? spellDataOf(entity.data) : emptySpellData;
  return {
    kind: data.spell_kind,
    range: data.range ?? '',
    area: data.area ?? '',
    duration: data.duration ?? '',
    damage: data.damage ?? '',
    concentration: data.concentration,
    higherLevels: data.higher_levels ?? '',
  };
}

const textOrNull = (text: string) => (text.trim() === '' ? null : text.trim());

/** Weapon/spell form state for the shared EntityForm. */
export function useSpellForm(entity: Entity | null): TypeForm {
  const { t } = useLingui();
  const kindLabels = useKindLabels();
  const [initial] = useState(() => initialDraft(entity));
  const [draft, setDraft] = useState(initial);
  const patch = (changes: Partial<Draft>) => setDraft((d) => ({ ...d, ...changes }));

  const textField = (id: string, text: string, key: TextKey, placeholder: string) => (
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
        onChange={(e) => patch({ [key]: e.target.value })}
      />
    </div>
  );

  return {
    valid: true,
    dirty: JSON.stringify(draft) !== JSON.stringify(initial),
    value: {
      data: {
        type: 'spell',
        spell_kind: draft.kind,
        range: textOrNull(draft.range),
        area: textOrNull(draft.area),
        duration: textOrNull(draft.duration),
        damage: textOrNull(draft.damage),
        concentration: draft.concentration,
        higher_levels: textOrNull(draft.higherLevels),
      },
      links: entity?.links ?? [],
    },
    fields: (
      <>
        <div className="flex flex-col gap-1">
          <label htmlFor="spell-kind" className={label}>{t`Kind`}</label>
          <select
            id="spell-kind"
            className={textInput}
            value={draft.kind}
            onChange={(e) => patch({ kind: e.target.value as SpellKind })}
          >
            {spellKinds.map((kind) => (
              <option key={kind} value={kind}>
                {kindLabels[kind]}
              </option>
            ))}
          </select>
        </div>
        {textField('spell-range', t`Range`, 'range', t`e.g. 60 ft`)}
        {textField('spell-area', t`Area`, 'area', t`e.g. 20 ft radius`)}
        {textField('spell-duration', t`Duration`, 'duration', t`e.g. 1 minute`)}
        {textField('spell-damage', t`Damage`, 'damage', t`e.g. 2d8 cold`)}
        <div className="flex items-center gap-3">
          <input
            id="spell-concentration"
            type="checkbox"
            checked={draft.concentration}
            onChange={(e) => patch({ concentration: e.target.checked })}
          />
          <label htmlFor="spell-concentration">{t`Concentration`}</label>
        </div>
      </>
    ),
    extras: (
      <div className="flex flex-col gap-1">
        <label htmlFor="spell-higher" className={label}>{t`At higher levels`}</label>
        <textarea
          id="spell-higher"
          rows={4}
          className={textInput}
          value={draft.higherLevels}
          onChange={(e) => patch({ higherLevels: e.target.value })}
        />
      </div>
    ),
  };
}
