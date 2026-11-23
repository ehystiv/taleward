import { useLingui } from '@lingui/react/macro';
import { CalendarDays, Hourglass } from 'lucide-react';
import { useState } from 'react';
import type { GameTime } from '../../bindings';
import type { TypeForm } from '../../components/section/EntityForm';
import { label, textInput } from '../../components/styles';
import { useCampaign } from '../campaign/api';
import { GameDateFields } from '../campaign/GameDateFields';
import type { Entity } from '../entities/types';
import { journalDateOf, todayLocal } from './journalDate';

/** Both clocks are kept, so switching the kind back and forth loses nothing. */
interface Draft {
  kind: 'game' | 'real';
  game: GameTime;
  real: string;
}

/** Journal form state for the shared EntityForm: the in-game or real date. */
export function useJournalForm(entity: Entity | null): TypeForm | null {
  const { t } = useLingui();
  const campaign = useCampaign().data;
  const [initial] = useState<Draft | null>(() => {
    if (!campaign) return null;
    const stored = entity ? journalDateOf(entity.data) : null;
    return {
      kind: stored?.kind ?? 'game',
      game: stored?.kind === 'game' ? stored : campaign.gameTime,
      real: stored?.kind === 'real' ? stored.date : todayLocal(),
    };
  });
  const [draft, setDraft] = useState(initial);
  if (!campaign || !initial || !draft) return null;
  const patch = (changes: Partial<Draft>) => setDraft({ ...draft, ...changes });

  const kinds = [
    { id: 'game', text: t`In-game`, Icon: Hourglass },
    { id: 'real', text: t`Real`, Icon: CalendarDays },
  ] as const;

  return {
    valid: draft.kind === 'game' || draft.real !== '',
    dirty: JSON.stringify(draft) !== JSON.stringify(initial),
    value: {
      data: {
        type: 'journal',
        date:
          draft.kind === 'game'
            ? { kind: 'game', ...draft.game }
            : { kind: 'real', date: draft.real },
      },
      links: entity?.links ?? [],
    },
    fields: (
      <>
        <div className="flex flex-col gap-1">
          <span className={label}>{t`Date`}</span>
          <div
            role="group"
            aria-label={t`Date kind`}
            className="inline-flex self-start overflow-hidden rounded-sm border border-border-subtle"
          >
            {kinds.map(({ id, text, Icon }) => (
              <button
                key={id}
                type="button"
                aria-pressed={draft.kind === id}
                onClick={() => patch({ kind: id })}
                className="inline-flex items-center gap-1 px-3 py-1 text-sm text-text-muted hover:text-text aria-pressed:bg-active-bg aria-pressed:text-gold-light [&+&]:border-l [&+&]:border-border-subtle"
              >
                <Icon aria-hidden="true" size={15} />
                {text}
              </button>
            ))}
          </div>
        </div>
        {draft.kind === 'game' ? (
          <GameDateFields
            idPrefix="journal-date"
            calendar={campaign.calendar}
            value={draft.game}
            withTime
            onChange={(game) => patch({ game })}
          />
        ) : (
          <div className="flex flex-col gap-1">
            <label htmlFor="journal-real-date" className={label}>{t`Real date`}</label>
            <input
              id="journal-real-date"
              type="date"
              className={`${textInput} font-num`}
              value={draft.real}
              onChange={(e) => patch({ real: e.target.value })}
            />
          </div>
        )}
      </>
    ),
    extras: null,
  };
}
