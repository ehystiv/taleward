import { useLingui } from '@lingui/react/macro';
import { sectionOfType } from '../../app/sections';
import { SectionPage } from '../../components/section/SectionPage';
import type { TableColumn } from '../../components/section/types';
import { formatRelative } from '../entities/formatRelative';
import { PlaceSheet } from './PlaceSheet';

const section = sectionOfType('place');

export function PlacesPage() {
  const { t, i18n } = useLingui();
  if (!section) return null;
  const updated = (iso: string) => formatRelative(iso, i18n.locale);
  const columns: TableColumn[] = [
    { id: 'folder', header: t`Folder`, render: (_place, { folderPath }) => folderPath ?? '—' },
    { id: 'updated', header: t`Updated`, render: (place) => updated(place.updatedAt) },
  ];
  return (
    <SectionPage
      type="place"
      title={i18n._(section.label)}
      singular={t`place`}
      color={section.color}
      Icon={section.icon}
      emptyText={i18n._(section.empty)}
      renderCardMeta={(place) => t`Updated ${updated(place.updatedAt)}`}
      columns={columns}
      renderSheet={(place) => <PlaceSheet place={place} color={section.color} />}
      // Interactive and world maps arrive in milestone 6.
      newData={{ type: 'place', place_kind: 'standard' }}
    />
  );
}
