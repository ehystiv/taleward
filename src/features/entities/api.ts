import {
  queryOptions,
  useMutation,
  keepPreviousData,
  useQuery,
  useQueryClient,
  type QueryKey,
  type UseMutationOptions,
} from '@tanstack/react-query';
import { toast } from '../../components/toast-store';
import { commands, type EntityInput, type EntityType } from '../../bindings';
import { useErrorMessage } from '../campaign/errors';

export const entitiesQuery = (type: EntityType) =>
  queryOptions({
    queryKey: ['entities', type],
    // The whole section at once: folder filtering, counts and search happen in the UI.
    queryFn: () => commands.listEntities(type, null, true),
  });

export const entityQuery = (id: string) =>
  queryOptions({ queryKey: ['entity', id], queryFn: () => commands.getEntity(id) });

export const trashQuery = queryOptions({
  queryKey: ['trash'],
  queryFn: () => commands.listTrash(null),
});

export const backlinksQuery = (id: string) =>
  queryOptions({ queryKey: ['backlinks', id], queryFn: () => commands.entityBacklinks(id) });

export const searchQuery = (query: string) =>
  queryOptions({ queryKey: ['search', query], queryFn: () => commands.searchEntities(query) });

export const useEntities = (type: EntityType) => useQuery(entitiesQuery(type));
export const useEntity = (id: string | null) =>
  useQuery({ ...entityQuery(id ?? ''), enabled: id !== null });
export const useTrash = () => useQuery(trashQuery);
export const useBacklinks = (id: string) => useQuery(backlinksQuery(id));
export const useSearchEntities = (query: string) =>
  useQuery({
    ...searchQuery(query.trim()),
    enabled: query.trim() !== '',
    placeholderData: keepPreviousData,
  });

/** Mutation that reports failures as a toast and refreshes the given queries on success. */
export function useCoreMutation<V, R>(
  run: (v: V) => Promise<R>,
  invalidate: QueryKey[],
  options: Pick<UseMutationOptions<R, Error, V>, 'mutationKey' | 'scope'> = {},
) {
  const queryClient = useQueryClient();
  const message = useErrorMessage();
  return useMutation({
    ...options,
    mutationFn: run,
    onSuccess: () =>
      Promise.all(invalidate.map((queryKey) => queryClient.invalidateQueries({ queryKey }))),
    onError: (error) => toast.error(message(error)),
  });
}

/** The guided path lists live summaries of the entities it created. */
export const guidedPathKey = ['guided-path'];

export const entityKeys = [
  ['entities'],
  ['entity'],
  ['trash'],
  ['backlinks'],
  ['search'],
  ['journal-timeline'],
  ['dashboard'],
  guidedPathKey,
];

export const useCreateEntity = () =>
  useCoreMutation((input: EntityInput) => commands.createEntity(input), entityKeys);

export const useUpdateEntity = () =>
  useCoreMutation(
    ({ id, input }: { id: string; input: EntityInput }) => commands.updateEntity(id, input),
    entityKeys,
  );

export const useDuplicateEntity = () =>
  useCoreMutation(
    ({ id, name }: { id: string; name: string }) => commands.duplicateEntity(id, name),
    entityKeys,
  );

export const useSetFavorite = () =>
  useCoreMutation(
    ({ id, favorite }: { id: string; favorite: boolean }) => commands.setFavorite(id, favorite),
    entityKeys,
  );

export interface MoveVariables {
  id: string;
  folderId: string | null;
  afterId?: string | null;
  beforeId?: string | null;
}

export const useMoveEntity = () =>
  useCoreMutation(
    ({ id, folderId, afterId = null, beforeId = null }: MoveVariables) =>
      commands.moveEntity(id, folderId, afterId, beforeId),
    entityKeys,
  );

export const useTrashEntity = () =>
  useCoreMutation((id: string) => commands.trashEntity(id), entityKeys);

export const useRestoreEntity = () =>
  useCoreMutation((id: string) => commands.restoreEntity(id), entityKeys);

export const usePurgeEntity = () =>
  useCoreMutation((id: string) => commands.purgeEntity(id), entityKeys);

export const useEmptyTrash = () => useCoreMutation(() => commands.emptyTrash(), entityKeys);
