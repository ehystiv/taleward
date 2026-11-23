import { useLingui } from '@lingui/react/macro';
import { GitCommitVertical } from 'lucide-react';
import { sectionOfType } from '../../app/sections';
import { SectionPage } from '../../components/section/SectionPage';
import { useCampaign } from '../campaign/api';
import { JournalList } from './JournalList';
import { JournalSheet } from './JournalSheet';
import { TimelineView } from './TimelineView';
import { useJournalForm } from './useJournalForm';

const section = sectionOfType('journal');

export function JournalPage() {
  const { t, i18n } = useLingui();
  const gameTime = useCampaign().data?.gameTime;
  if (!section || !gameTime) return null;
  return (
    <SectionPage
      type="journal"
      title={i18n._(section.label)}
      singular={t`journal entry`}
      color={section.color}
      Icon={section.icon}
      emptyText={i18n._(section.empty)}
      renderCardMeta={() => null}
      columns={[]}
      renderList={(entries, actions) => (
        <JournalList entities={entries} actions={actions} color={section.color} />
      )}
      renderSheet={(entry) => <JournalSheet entry={entry} color={section.color} />}
      // The form always supplies the date; this is only the type of a new entry.
      newData={{ type: 'journal', date: { kind: 'game', ...gameTime } }}
      useTypeForm={useJournalForm}
      extraView={{
        label: t`Timeline view`,
        Icon: GitCommitVertical,
        render: () => <TimelineView />,
      }}
    />
  );
}
