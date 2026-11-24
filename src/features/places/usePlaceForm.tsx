import { useLingui } from '@lingui/react/macro';
import { useState } from 'react';
import type { EntityData } from '../../bindings';
import type { TypeForm } from '../../components/section/EntityForm';
import { useCreateEntity, useUpdateEntity } from '../entities/api';
import type { Entity } from '../entities/types';
import { useCreatePlaceInside, usePlaceDescendants, usePlaceTree, useSetPlaceParent } from './api';
import { PlacePicker } from './PlacePicker';

export const newPlaceData: EntityData = { type: 'place', place_kind: 'standard' };

/**
 * Place form state for the shared EntityForm: the "Located in" parent.
 * `presetParent` is the parent of a new place, e.g. from "New place inside".
 */
export function usePlaceForm(entity: Entity | null, presetParent: string | null): TypeForm {
  const { t } = useLingui();
  const [preset] = useState(presetParent);
  // `undefined` means the parent was not touched, so the stored one stands.
  const [chosen, setChosen] = useState<string | null | undefined>(undefined);
  const [opened, setOpened] = useState(false);
  const tree = usePlaceTree(entity?.id ?? null).data;
  const stored = entity ? (tree?.ancestors.at(-1)?.id ?? null) : preset;
  const descendants = usePlaceDescendants(entity?.id ?? null, opened).data ?? [];
  const create = useCreateEntity();
  const update = useUpdateEntity();
  const createInside = useCreatePlaceInside();
  const setParent = useSetPlaceParent();

  const parentId = chosen === undefined ? stored : chosen;
  const changed = parentId !== stored;

  return {
    valid: true,
    dirty: changed,
    // The parent is saved on its own, so the entity's own data and links stay as they are.
    value: { data: entity?.data ?? newPlaceData, links: entity?.links ?? [] },
    save: async (input) => {
      if (!entity) {
        return parentId ? createInside.mutateAsync({ parentId, input }) : create.mutateAsync(input);
      }
      await update.mutateAsync({ id: entity.id, input });
      if (changed) await setParent.mutateAsync({ id: entity.id, parentId });
    },
    fields: (
      <PlacePicker
        id="place-parent"
        label={t`Located in`}
        value={parentId}
        hidden={entity ? [entity.id, ...descendants] : []}
        onChange={setChosen}
        onOpen={() => setOpened(true)}
      />
    ),
    extras: null,
  };
}
