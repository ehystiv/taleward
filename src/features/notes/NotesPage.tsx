import { useLingui } from '@lingui/react/macro';
import { sectionOfType } from '../../app/sections';
import { SectionPage } from '../../components/section/SectionPage';
import type { TableColumn } from '../../components/section/types';
import { formatRelative } from '../entities/formatRelative';
import { NoteSheet } from './NoteSheet';
import { useNoteForm } from './useNoteForm';

const section = sectionOfType('note');

export function NotesPage() {
  const { t, i18n } = useLingui();
  if (!section) return null;
  const updated = (iso: string) => formatRelative(iso, i18n.locale);
  const columns: TableColumn[] = [
    { id: 'folder', header: t`Folder`, render: (_note, { folderPath }) => folderPath ?? '—' },
    { id: 'updated', header: t`Updated`, render: (note) => updated(note.updatedAt) },
  ];
  return (
    <SectionPage
      type="note"
      title={i18n._(section.label)}
      singular={t`note`}
      color={section.color}
      Icon={section.icon}
      emptyText={i18n._(section.empty)}
      renderCardMeta={(note) => t`Updated ${updated(note.updatedAt)}`}
      columns={columns}
      renderSheet={(note) => <NoteSheet note={note} color={section.color} />}
      newData={{ type: 'note' }}
      useTypeForm={useNoteForm}
    />
  );
}
