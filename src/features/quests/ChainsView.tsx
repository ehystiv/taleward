import { useLingui } from '@lingui/react/macro';
import { ArrowRight, CircleCheck, CircleX, CornerDownRight, ScrollText } from 'lucide-react';
import { Fragment } from 'react';
import { useSectionApi } from '../../components/section/SectionApi';
import type { EntitySummary } from '../entities/types';
import { useQuestChains } from './api';
import { categoryColor, questDataOf } from './questData';
import { useStatusLabels } from './useQuestLabels';

function Node({ quest, sub = false }: { quest: EntitySummary; sub?: boolean }) {
  const api = useSectionApi();
  const statusLabels = useStatusLabels();
  const { category, status } = questDataOf(quest.data);
  const Icon =
    status === 'completed'
      ? CircleCheck
      : status === 'failed'
        ? CircleX
        : sub
          ? CornerDownRight
          : ScrollText;
  return (
    <button
      type="button"
      title={statusLabels[status]}
      onClick={() => api.open(quest.id)}
      style={{ borderColor: categoryColor(category) }}
      className="inline-flex max-w-[18rem] items-center gap-2 rounded-sm border bg-surface px-3 py-1.5 text-sm hover:bg-active-bg"
    >
      <Icon aria-hidden="true" size={15} style={{ color: categoryColor(category) }} />
      <span
        className={`min-w-0 break-words text-left ${status === 'active' ? '' : 'text-text-secondary'}`}
      >
        {quest.name}
      </span>
      <span className="sr-only">{statusLabels[status]}</span>
    </button>
  );
}

/** Every quest chain as a row of quests joined by arrows, sub-quests indented below their parent. */
export function ChainsView() {
  const { t } = useLingui();
  const trees = useQuestChains().data ?? [];
  if (trees.length === 0) {
    return (
      <p className="italic text-text-secondary">
        {t`No chains yet. Open a quest and use "Complete and continue" or "New sub-quest" to start one.`}
      </p>
    );
  }
  return (
    <ul aria-label={t`Quest chains`} className="flex flex-col gap-6">
      {trees.map((tree, index) => (
        <li key={tree.quests[0]?.quest.id ?? index} className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {tree.quests.map(({ quest }, i) => (
              <Fragment key={quest.id}>
                {i > 0 && <ArrowRight aria-hidden="true" size={16} className="text-text-muted" />}
                <Node quest={quest} />
              </Fragment>
            ))}
          </div>
          {tree.quests.map(({ quest, subQuests }) =>
            subQuests.length > 0 ? (
              <ul
                key={quest.id}
                aria-label={t`Sub-quests of ${quest.name}`}
                className="ml-8 flex flex-col items-start gap-1 border-l border-border-faint pl-4"
              >
                {subQuests.map((sub) => (
                  <li key={sub.id}>
                    <Node quest={sub} sub />
                  </li>
                ))}
              </ul>
            ) : null,
          )}
        </li>
      ))}
    </ul>
  );
}
