import { useLingui } from '@lingui/react/macro';
import { Link } from '@tanstack/react-router';
import { ChevronRight, Coins } from 'lucide-react';
import type { CSSProperties } from 'react';
import type { EntitySummary } from '../entities/types';
import { useOpenEntity } from '../entities/useOpenEntity';
import { CategoryChip } from '../quests/CategoryChip';
import { categoryColor, progressOf, questDataOf } from '../quests/questData';

function QuestRow({ quest }: { quest: EntitySummary }) {
  const { t } = useLingui();
  const open = useOpenEntity();
  const data = questDataOf(quest.data);
  const { done, total } = progressOf(data);
  return (
    <li>
      <button
        type="button"
        onClick={() => open(quest)}
        style={{ '--cat': categoryColor(data.category) } as CSSProperties}
        className="flex w-full min-w-0 flex-col gap-2 rounded-md border border-border-faint bg-surface p-3 text-left hover:border-gold/50"
      >
        <span className="flex flex-wrap items-center justify-between gap-2">
          <span className="min-w-0 font-display break-words text-text">{quest.name}</span>
          <CategoryChip category={data.category} />
        </span>
        <span className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-text-secondary">
          {total > 0 && (
            <span className="inline-flex items-center gap-2">
              <span className="font-num">{t`${done}/${total} objectives`}</span>
              <span
                aria-hidden="true"
                className="h-1 w-[72px] overflow-hidden rounded-sm bg-surface-deep"
              >
                <span
                  className="block h-full bg-(--cat)"
                  style={{ width: `${(done / total) * 100}%` }}
                />
              </span>
            </span>
          )}
          {data.reward !== '' && (
            <span className="inline-flex items-center gap-2">
              <Coins aria-hidden="true" size={14} />
              {t`Reward: ${data.reward}`}
            </span>
          )}
        </span>
      </button>
    </li>
  );
}

/** The most recently updated active quests, each opening its sheet. */
export function ActiveQuests({ quests }: { quests: EntitySummary[] }) {
  const { t } = useLingui();
  return (
    <section aria-labelledby="dashboard-quests" className="min-w-0">
      <div className="mb-3 flex items-baseline justify-between gap-3 border-b border-border-faint pb-2">
        <h2
          id="dashboard-quests"
          className="font-display text-sm text-gold [font-variant:small-caps]"
        >
          {t`Active quests`}
        </h2>
        <Link
          to="/campaign/quests"
          className="inline-flex items-center gap-1 font-display text-xs text-text-muted [font-variant:small-caps] hover:text-gold-light"
        >
          {t`All quests`}
          <ChevronRight aria-hidden="true" size={14} />
        </Link>
      </div>
      {quests.length === 0 ? (
        <p className="italic text-text-secondary">{t`No active quests.`}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {quests.map((quest) => (
            <QuestRow key={quest.id} quest={quest} />
          ))}
        </ul>
      )}
    </section>
  );
}
