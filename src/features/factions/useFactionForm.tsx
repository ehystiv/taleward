import { useLingui } from '@lingui/react/macro';
import { useState } from 'react';
import type { TypeForm } from '../../components/section/EntityForm';
import { ColorSwatches } from '../../components/section/ColorSwatches';
import { label, textInput } from '../../components/styles';
import type { Entity } from '../entities/types';
import { emptyFactionData, factionDataOf } from './factionData';

/** Faction form state for the shared EntityForm: motto and color. */
export function useFactionForm(entity: Entity | null): TypeForm {
  const { t } = useLingui();
  const [initial] = useState(() => (entity ? factionDataOf(entity.data) : emptyFactionData));
  const [draft, setDraft] = useState(initial);
  return {
    valid: true,
    dirty: draft.motto !== initial.motto || draft.color !== initial.color,
    value: { data: { type: 'faction', ...draft }, links: entity?.links ?? [] },
    fields: (
      <>
        <div className="flex flex-col gap-1">
          <label htmlFor="faction-motto" className={label}>{t`Motto`}</label>
          <input
            id="faction-motto"
            className={textInput}
            value={draft.motto}
            autoComplete="off"
            onChange={(e) => setDraft({ ...draft, motto: e.target.value })}
          />
        </div>
        <ColorSwatches
          name="faction-color"
          value={draft.color}
          onChange={(color) => setDraft({ ...draft, color })}
        />
      </>
    ),
    extras: null,
  };
}
