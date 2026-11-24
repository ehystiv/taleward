import { useLingui } from '@lingui/react/macro';
import { useRef, useState } from 'react';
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
  // A retry after a failed second step must update the note, not create it again.
  const createdId = useRef<string | null>(null);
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
      let id = entity?.id ?? createdId.current;
      if (id) {
        await update.mutateAsync({ id, input });
      } else {
        id = (await create.mutateAsync(input)).id;
        createdId.current = id;
      }
      if (changed) await setPlaces.mutateAsync({ id, placeIds });
    },
    fields: null,
    extras: (
      <PlacesPicker id="note-places" label={t`Linked to`} value={placeIds} onChange={setChosen} />
    ),
  };
}
