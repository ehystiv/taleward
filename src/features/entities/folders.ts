import { queryOptions, useQuery } from '@tanstack/react-query';
import { commands } from '../../bindings';
import { useCoreMutation } from './api';

/** Folders are scoped per section; the scope is the entity type. */
export const foldersQuery = (scope: string) =>
  queryOptions({ queryKey: ['folders', scope], queryFn: () => commands.listFolders(scope) });

export const useFolders = (scope: string) => useQuery(foldersQuery(scope));

const keys = [['folders']];

export const useCreateFolder = () =>
  useCoreMutation(
    ({ scope, name, parentId }: { scope: string; name: string; parentId: string | null }) =>
      commands.createFolder(scope, name, parentId),
    keys,
  );

export const useRenameFolder = () =>
  useCoreMutation(
    ({ id, name }: { id: string; name: string }) => commands.renameFolder(id, name),
    keys,
  );

export const useDeleteFolder = () =>
  useCoreMutation((id: string) => commands.deleteFolder(id), keys);

export const useMoveFolder = () =>
  useCoreMutation(
    ({
      id,
      parentId,
      afterId = null,
      beforeId = null,
    }: {
      id: string;
      parentId: string | null;
      afterId?: string | null;
      beforeId?: string | null;
    }) => commands.moveFolder(id, parentId, afterId, beforeId),
    keys,
  );
