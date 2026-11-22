import { useLingui } from '@lingui/react/macro';
import { Plus, X } from 'lucide-react';
import { useState } from 'react';
import type { Objective, QuestCategory } from '../../bindings';
import type { TypeForm } from '../../components/section/EntityForm';
import { ghostButton, iconButton, label, textInput } from '../../components/styles';
import type { Entity } from '../entities/types';
import { categories, emptyQuestData, parseXp, questDataOf } from './questData';
import { useCategoryLabels } from './useQuestLabels';

/** Everything the form edits; status stays as stored (it is set from the sheet). */
interface Draft {
  category: QuestCategory;
  objectives: Objective[];
  reward: string;
  xp: string;
}

function initialDraft(entity: Entity | null): Draft {
  const data = entity ? questDataOf(entity.data) : emptyQuestData;
  return {
    category: data.category,
    objectives: data.objectives,
    reward: data.reward,
    xp: data.xp === null ? '' : String(data.xp),
  };
}

/** Quest form state for the shared EntityForm: category, reward, XP and the objectives list. */
export function useQuestForm(entity: Entity | null): TypeForm {
  const { t } = useLingui();
  const categoryLabels = useCategoryLabels();
  const [initial] = useState(() => initialDraft(entity));
  const [draft, setDraft] = useState(initial);
  const patch = (changes: Partial<Draft>) => setDraft((d) => ({ ...d, ...changes }));
  const setObjectives = (objectives: Objective[]) => patch({ objectives });

  const xp = parseXp(draft.xp);
  const stored = entity ? questDataOf(entity.data) : emptyQuestData;

  return {
    valid: xp.ok,
    dirty: JSON.stringify(draft) !== JSON.stringify(initial),
    value: {
      data: {
        type: 'quest',
        category: draft.category,
        status: stored.status,
        // Blank rows are dropped: an objective without text means nothing.
        objectives: draft.objectives.filter((o) => o.text.trim() !== ''),
        reward: draft.reward.trim(),
        xp: xp.value,
      },
      links: entity?.links ?? [],
    },
    fields: (
      <>
        <div className="flex flex-col gap-1">
          <label htmlFor="quest-category" className={label}>{t`Category`}</label>
          <select
            id="quest-category"
            className={textInput}
            value={draft.category}
            onChange={(e) => patch({ category: e.target.value as QuestCategory })}
          >
            {categories.map((c) => (
              <option key={c} value={c}>
                {categoryLabels[c]}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="quest-reward" className={label}>{t`Reward`}</label>
          <input
            id="quest-reward"
            className={textInput}
            value={draft.reward}
            autoComplete="off"
            onChange={(e) => patch({ reward: e.target.value })}
          />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="quest-xp" className={label}>{t`XP`}</label>
          <input
            id="quest-xp"
            className={textInput}
            value={draft.xp}
            inputMode="numeric"
            autoComplete="off"
            aria-invalid={!xp.ok}
            aria-describedby={xp.ok ? undefined : 'quest-xp-error'}
            onChange={(e) => patch({ xp: e.target.value })}
          />
          {!xp.ok && (
            <span id="quest-xp-error" role="alert" className="text-sm text-danger">
              {t`Enter a whole number of 0 or more.`}
            </span>
          )}
        </div>
      </>
    ),
    extras: (
      <div className="flex flex-col gap-2">
        <span className={label}>{t`Objectives`}</span>
        <ul className="flex flex-col gap-2">
          {draft.objectives.map((objective, index) => (
            <li key={objective.id} className="flex items-center gap-2">
              <input
                className={textInput}
                value={objective.text}
                autoComplete="off"
                aria-label={t`Objective ${index + 1}`}
                onChange={(e) =>
                  setObjectives(
                    draft.objectives.map((o) =>
                      o.id === objective.id ? { ...o, text: e.target.value } : o,
                    ),
                  )
                }
              />
              <button
                type="button"
                className={iconButton}
                aria-label={t`Remove objective ${index + 1}`}
                onClick={() => setObjectives(draft.objectives.filter((o) => o.id !== objective.id))}
              >
                <X aria-hidden="true" size={16} />
              </button>
            </li>
          ))}
        </ul>
        <button
          type="button"
          className={`${ghostButton} self-start`}
          onClick={() =>
            setObjectives([...draft.objectives, { id: crypto.randomUUID(), text: '', done: false }])
          }
        >
          <Plus aria-hidden="true" size={16} />
          {t`Add objective`}
        </button>
      </div>
    ),
  };
}
