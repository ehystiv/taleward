import { useLingui } from '@lingui/react/macro';
import { Check, CircleCheck, CircleDot, CircleX, type LucideIcon } from 'lucide-react';
import type { QuestStatus } from '../../bindings';
import { EntityImage } from '../../components/section/EntityImage';
import { SheetTitle } from '../../components/section/SheetParts';
import { RichText } from '../../editor/RichText';
import type { Entity } from '../entities/types';
import { useSetQuestStatus, useToggleObjective } from './api';
import { CategoryChip } from './CategoryChip';
import { ChainPanel } from './ChainPanel';
import { categoryColor, questDataOf, statuses } from './questData';
import { useStatusLabels } from './useQuestLabels';

const statusIcons: Record<QuestStatus, LucideIcon> = {
  active: CircleDot,
  completed: CircleCheck,
  failed: CircleX,
};

interface QuestSheetProps {
  quest: Entity;
  /** Asks how to close the quest; choosing "Completed" goes through it. */
  onComplete: () => void;
}

export function QuestSheet({ quest, onComplete }: QuestSheetProps) {
  const { t } = useLingui();
  const statusLabels = useStatusLabels();
  const setStatus = useSetQuestStatus();
  const toggle = useToggleObjective();
  const data = questDataOf(quest.data);

  function choose(status: QuestStatus) {
    if (status === data.status) return;
    if (status === 'completed') onComplete();
    else setStatus.mutate({ id: quest.id, status });
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[16rem_minmax(0,1fr)]">
      <div className="flex flex-col gap-4">
        <EntityImage
          assetId={quest.imageAssetId}
          color={categoryColor(data.category)}
          className="aspect-[4/5] w-full border border-gold/60 p-1.5"
        />
        <ChainPanel questId={quest.id} />
      </div>
      <div className="flex min-w-0 flex-col gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <CategoryChip category={data.category} />
          <div
            role="group"
            aria-label={t`Status`}
            className="inline-flex overflow-hidden rounded-sm border border-border-subtle"
          >
            {statuses.map((status) => {
              const Icon = statusIcons[status];
              return (
                <button
                  key={status}
                  type="button"
                  aria-pressed={data.status === status}
                  title={
                    status === 'completed'
                      ? t`Opens a dialog to finish or continue the quest`
                      : undefined
                  }
                  onClick={() => choose(status)}
                  className="inline-flex items-center gap-1 px-3 py-1 text-sm text-text-muted hover:text-text aria-pressed:bg-active-bg aria-pressed:text-gold-light [&+&]:border-l [&+&]:border-border-subtle"
                >
                  <Icon aria-hidden="true" size={15} />
                  {statusLabels[status]}
                </button>
              );
            })}
          </div>
        </div>
        {data.objectives.length > 0 && (
          <div className="flex flex-col gap-2">
            <SheetTitle>{t`Objectives`}</SheetTitle>
            <ul className="flex flex-col gap-0.5">
              {data.objectives.map((objective) => (
                <li key={objective.id}>
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={objective.done}
                    onClick={() => toggle.mutate({ id: quest.id, objectiveId: objective.id })}
                    className="group flex w-full items-start gap-2 rounded-sm px-2 py-1 text-left hover:bg-active-bg"
                  >
                    <span
                      aria-hidden="true"
                      className={`mt-1 grid size-[18px] shrink-0 place-items-center rounded-[3px] border border-gold text-surface-deep ${
                        objective.done ? 'bg-gold-solid' : ''
                      }`}
                    >
                      {objective.done && <Check size={13} strokeWidth={3} />}
                    </span>
                    <span className={objective.done ? 'text-text-muted line-through' : ''}>
                      {objective.text}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        {(data.reward !== '' || data.xp !== null) && (
          <div className="flex flex-wrap justify-between gap-3 rounded-md border border-l-[3px] border-gold/40 border-l-gold bg-gold/10 p-3">
            <div>
              <span className="block font-display text-xs text-text-muted [font-variant:small-caps]">
                {t`Reward`}
              </span>
              {data.reward}
            </div>
            {data.xp !== null && <span className="font-num text-gold">{t`${data.xp} XP`}</span>}
          </div>
        )}
        <SheetTitle>{t`Description`}</SheetTitle>
        <RichText doc={quest.body} />
      </div>
    </div>
  );
}
