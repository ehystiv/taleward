import { queryOptions, useQuery } from '@tanstack/react-query';
import { commands, type EntityInput } from '../../bindings';
import { entityKeys, useCoreMutation } from '../entities/api';

// Under the `entities` key so every entity write also refreshes the trees.
export const usePlaceTree = (id: string | null) =>
  useQuery(
    queryOptions({
      queryKey: ['entities', 'place-tree', id],
      queryFn: () => commands.placeTree(id ?? ''),
      enabled: id !== null,
    }),
  );

/** Ids of every place below `id`, walking the tree one level per call. */
async function descendantsOf(id: string) {
  const found: string[] = [];
  const pending = [id];
  for (let next = pending.pop(); next; next = pending.pop()) {
    const { children } = await commands.placeTree(next);
    for (const child of children) {
      found.push(child.id);
      pending.push(child.id);
    }
  }
  return found;
}

export const usePlaceDescendants = (id: string | null) =>
  useQuery({
    queryKey: ['entities', 'place-descendants', id],
    queryFn: () => descendantsOf(id ?? ''),
    enabled: id !== null,
  });

export const useSetPlaceParent = () =>
  useCoreMutation(
    ({ id, parentId }: { id: string; parentId: string | null }) =>
      commands.setPlaceParent(id, parentId),
    entityKeys,
  );

export const useCreatePlaceInside = () =>
  useCoreMutation(
    ({ parentId, input }: { parentId: string; input: EntityInput }) =>
      commands.createPlaceInside(parentId, input),
    entityKeys,
  );
