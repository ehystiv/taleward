import { useLingui } from '@lingui/react/macro';
import { useEffect, useState } from 'react';
import { sectionOfType } from '../../app/sections';
import type { UseTypeForm } from '../../components/section/EntityForm';
import { SectionPage } from '../../components/section/SectionPage';
import type { TableColumn } from '../../components/section/types';
import { formatRelative } from '../entities/formatRelative';
import { PlaceSheet } from './PlaceSheet';
import { newPlaceData, usePlaceForm } from './usePlaceForm';

const section = sectionOfType('place');

export function PlacesPage() {
  const { t, i18n } = useLingui();
  // The parent of the next new place; it serves one form only.
  const [inside, setInside] = useState<string | null>(null);
  const useForm: UseTypeForm = (entity) => {
    useEffect(() => () => setInside(null), []);
    return usePlaceForm(entity, inside);
  };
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
      renderSheet={(place) => (
        <PlaceSheet place={place} color={section.color} onNewInside={setInside} />
      )}
      newData={newPlaceData}
      useTypeForm={useForm}
    />
  );
}
