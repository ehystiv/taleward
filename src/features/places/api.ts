import { queryOptions, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { commands, type EntityInput } from '../../bindings';
import { entityKeys, useCoreMutation } from '../entities/api';

// Under the `entities` key so every entity write also refreshes the trees.
const placeTreeQuery = (id: string | null) =>
  queryOptions({
    queryKey: ['entities', 'place-tree', id],
    queryFn: () => commands.placeTree(id ?? ''),
    enabled: id !== null,
  });

export const usePlaceTree = (id: string | null) => useQuery(placeTreeQuery(id));

/** Ids of every place below `id`; the trees are cached, so each is fetched once. */
async function descendantsOf(queryClient: QueryClient, id: string) {
  const found: string[] = [];
  const pending = [id];
  for (let next = pending.pop(); next; next = pending.pop()) {
    const { children } = await queryClient.fetchQuery({
      ...placeTreeQuery(next),
      staleTime: 60_000,
    });
    for (const child of children) {
      found.push(child.id);
      pending.push(child.id);
    }
  }
  return found;
}

/** Loads only once `enabled`, i.e. when the picker is first used. */
export function usePlaceDescendants(id: string | null, enabled: boolean) {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: ['entities', 'place-descendants', id],
    queryFn: () => descendantsOf(queryClient, id ?? ''),
    enabled: enabled && id !== null,
  });
}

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
