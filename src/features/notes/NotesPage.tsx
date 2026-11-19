import { useLingui } from '@lingui/react/macro';
import { sectionOfType } from '../../app/sections';
import { SectionPage } from '../../components/section/SectionPage';
import type { TableColumn } from '../../components/section/types';
import { NoteSheet } from './NoteSheet';

const section = sectionOfType('note');

export function NotesPage() {
  const { t, i18n } = useLingui();
  if (!section) return null;
  const columns: TableColumn[] = [
    { id: 'folder', header: t`Folder`, render: (_note, { folderPath }) => folderPath ?? '—' },
  ];
  return (
    <SectionPage
      type="note"
      title={i18n._(section.label)}
      singular={t`note`}
      color={section.color}
      Icon={section.icon}
      emptyText={i18n._(section.empty)}
      renderCardMeta={(_note, folderPath) => folderPath}
      columns={columns}
      renderSheet={(note) => <NoteSheet note={note} color={section.color} />}
      newData={{ type: 'note' }}
    />
  );
}
