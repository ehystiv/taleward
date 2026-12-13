import { useLingui } from '@lingui/react/macro';
import { CircleCheck, GitBranch } from 'lucide-react';
import { useState } from 'react';
import { sectionOfType } from '../../app/sections';
import { SectionPage } from '../../components/section/SectionPage';
import type { TableColumn } from '../../components/section/types';
import { formatRelative } from '../entities/formatRelative';
import type { EntitySummary } from '../entities/types';
import { CategoryChip } from './CategoryChip';
import { ChainsView } from './ChainsView';
import { CompleteDialog } from './CompleteDialog';
import { categoryColor, emptyQuestData, progressOf, questDataOf, statuses } from './questData';
import { QuestSheet } from './QuestSheet';
import { useQuestForm } from './useQuestForm';
import { useStatusLabels } from './useQuestLabels';

const section = sectionOfType('quest');

function Progress({ quest }: { quest: EntitySummary }) {
  const { t } = useLingui();
  const data = questDataOf(quest.data);
  const { done, total } = progressOf(data);
  if (total === 0) return <span className="text-text-muted">—</span>;
  return (
    <span className="inline-flex items-center gap-2">
      <span
        role="progressbar"
        aria-label={t`Objectives of ${quest.name}`}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={done}
        className="h-1 w-[72px] overflow-hidden rounded-sm bg-surface-deep"
      >
        <span
          className="block h-full"
          style={{ width: `${(done / total) * 100}%`, background: categoryColor(data.category) }}
        />
      </span>
      <span className="font-num">
        {done}/{total}
      </span>
    </span>
  );
}

export function QuestsPage() {
  const { t, i18n } = useLingui();
  const statusLabels = useStatusLabels();
  const [completing, setCompleting] = useState<{ id: string; name: string } | null>(null);
  if (!section) return null;
  const updated = (iso: string) => formatRelative(iso, i18n.locale);
  const xpText = (xp: number | null) => (xp === null ? '—' : t`${xp} XP`);

  function cardMeta(quest: EntitySummary) {
    const data = questDataOf(quest.data);
    return (
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CategoryChip category={data.category} />
          <span className="font-num text-xs text-gold">{xpText(data.xp)}</span>
        </div>
        <Progress quest={quest} />
        {data.status === 'active' && (
          <button
            type="button"
            aria-label={t`Complete ${quest.name}`}
            onClick={() => setCompleting(quest)}
            className="inline-flex items-center gap-1 self-start py-1 -my-1 font-display text-xs text-sec-gear hover:brightness-125"
          >
            <CircleCheck aria-hidden="true" size={13} />
            {t`Complete`}
          </button>
        )}
      </div>
    );
  }

  const columns: TableColumn[] = [
    {
      id: 'category',
      header: t`Category`,
      render: (quest) => <CategoryChip category={questDataOf(quest.data).category} />,
    },
    { id: 'progress', header: t`Objectives`, render: (quest) => <Progress quest={quest} /> },
    {
      id: 'xp',
      header: t`XP`,
      align: 'right',
      render: (quest) => <span className="font-num">{xpText(questDataOf(quest.data).xp)}</span>,
    },
    { id: 'folder', header: t`Folder`, render: (_quest, { folderPath }) => folderPath ?? '—' },
    { id: 'updated', header: t`Updated`, render: (quest) => updated(quest.updatedAt) },
  ];

  return (
    <SectionPage
      type="quest"
      title={i18n._(section.label)}
      singular={t`quest`}
      color={section.color}
      Icon={section.icon}
      emptyText={i18n._(section.empty)}
      renderCardMeta={cardMeta}
      columns={columns}
      renderSheet={(quest) => <QuestSheet quest={quest} onComplete={() => setCompleting(quest)} />}
      newData={{ type: 'quest', ...emptyQuestData }}
      useTypeForm={useQuestForm}
      tabs={{
        label: t`Status`,
        items: statuses.map((id) => ({ id, label: statusLabels[id] })),
        of: (quest) => questDataOf(quest.data).status,
      }}
      extraView={{ label: t`Chains view`, Icon: GitBranch, render: () => <ChainsView /> }}
      extras={
        completing && <CompleteDialog quest={completing} onClose={() => setCompleting(null)} />
      }
    />
  );
}
