import { useLingui } from '@lingui/react/macro';
import { useState } from 'react';
import type { TypeForm } from '../../components/section/EntityForm';
import { useCreateEntity, useUpdateEntity } from '../entities/api';
import type { Entity } from '../entities/types';
import { PlacesPicker } from '../places/PlacePicker';
import { useNotePlaces, useSetNotePlaces } from './api';

const sameIds = (a: string[], b: string[]) =>
  a.length === b.length && a.every((id) => b.includes(id));

/** Note form state for the shared EntityForm: the places the note is linked to. */
export function useNoteForm(entity: Entity | null): TypeForm {
  const { t } = useLingui();
  // `undefined` means the places were not touched, so the stored ones stand.
  const [chosen, setChosen] = useState<string[] | undefined>(undefined);
  const stored = useNotePlaces(entity?.id ?? null).data?.map((p) => p.id);
  const create = useCreateEntity();
  const update = useUpdateEntity();
  const setPlaces = useSetNotePlaces();

  const placeIds = chosen ?? stored ?? [];
  const changed = chosen !== undefined && !sameIds(chosen, stored ?? []);

  return {
    valid: true,
    dirty: changed,
    // The places are saved on their own, so the entity's own data and links stay as they are.
    value: { data: entity?.data ?? { type: 'note' }, links: entity?.links ?? [] },
    save: async (input) => {
      const saved = entity
        ? await update.mutateAsync({ id: entity.id, input })
        : await create.mutateAsync(input);
      if (changed) await setPlaces.mutateAsync({ id: saved.id, placeIds });
    },
    fields: null,
    extras: (
      <PlacesPicker id="note-places" label={t`Linked to`} value={placeIds} onChange={setChosen} />
    ),
  };
}
