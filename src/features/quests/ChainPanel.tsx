import { useLingui } from '@lingui/react/macro';
import { ArrowLeft, ArrowRight, CornerDownRight, Plus } from 'lucide-react';
import { useSectionApi } from '../../components/section/SectionApi';
import { SheetTitle } from '../../components/section/SheetParts';
import { iconButton } from '../../components/styles';
import type { EntitySummary } from '../entities/types';
import { useCreateSubQuest, useQuestChain } from './api';
import { categoryColor, progressOf, questDataOf } from './questData';
import { useStatusLabels } from './useQuestLabels';

const link =
  'flex items-center gap-2 rounded-sm border border-border-faint p-2 text-left text-sm hover:border-gold hover:bg-active-bg';
const direction = 'block font-display text-[0.625rem] uppercase tracking-[0.12em] text-text-muted';

/** Previous and next quests of the chain, the parent quest, and the sub-quests. */
export function ChainPanel({ questId }: { questId: string }) {
  const { t } = useLingui();
  const api = useSectionApi();
  const statusLabels = useStatusLabels();
  const chain = useQuestChain(questId).data;
  const createSubQuest = useCreateSubQuest();
  if (!chain) return null;

  const neighbour = (quest: EntitySummary, text: string, arrow: 'back' | 'forward') => (
    <button key={quest.id} type="button" className={link} onClick={() => api.open(quest.id)}>
      {arrow === 'back' && <ArrowLeft aria-hidden="true" size={16} />}
      <span className="min-w-0 flex-1">
        <span className={direction}>{text}</span>
        {quest.name}
      </span>
      {arrow === 'forward' && <ArrowRight aria-hidden="true" size={16} />}
    </button>
  );

  function newSubQuest() {
    api.create((input) => createSubQuest.mutateAsync({ parentId: questId, input }));
  }

  return (
    <>
      {(chain.previous.length > 0 || chain.next.length > 0 || chain.parent) && (
        <div className="flex flex-col gap-2">
          <SheetTitle>{t`Chain`}</SheetTitle>
          {chain.previous.map((q) => neighbour(q, t`Previous`, 'back'))}
          {chain.next.map((q) => neighbour(q, t`Next`, 'forward'))}
          {chain.parent && neighbour(chain.parent, t`Parent quest`, 'back')}
        </div>
      )}
      <div className="flex flex-col gap-2">
        <SheetTitle>
          {t`Sub-quests`}
          <button
            type="button"
            className={`${iconButton} order-2`}
            aria-label={t`New sub-quest`}
            title={t`New sub-quest`}
            onClick={newSubQuest}
          >
            <Plus aria-hidden="true" size={16} />
          </button>
        </SheetTitle>
        {chain.subQuests.length === 0 && (
          <p className="text-sm text-text-muted">{t`No sub-quests yet.`}</p>
        )}
        <ul className="flex flex-col gap-1">
          {chain.subQuests.map((sub) => {
            const data = questDataOf(sub.data);
            const { done, total } = progressOf(data);
            return (
              <li key={sub.id}>
                <button
                  type="button"
                  className="flex w-full items-center gap-2 rounded-sm px-2 py-1 text-left hover:bg-active-bg"
                  onClick={() => api.open(sub.id)}
                >
                  <CornerDownRight
                    aria-hidden="true"
                    size={16}
                    style={{ color: categoryColor(data.category) }}
                  />
                  <span className="min-w-0 flex-1 break-words">{sub.name}</span>
                  <span className="shrink-0 font-num text-xs text-text-muted">
                    {statusLabels[data.status]}
                    {total > 0 && ` · ${done}/${total}`}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </>
  );
}
