import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { commands, type GameSystem_Deserialize } from '../../bindings';
import { campaignQuery } from '../campaign/api';

const libraryQuery = queryOptions({
  queryKey: ['systems', 'library'],
  queryFn: () => commands.listSystems(),
});

const campaignSystemQuery = queryOptions({
  queryKey: ['campaign-system'],
  queryFn: () => commands.getCampaignSystem(),
});

export const useLibrary = () => useQuery(libraryQuery);
export const useCampaignSystem = () => useQuery(campaignSystemQuery);

export const useSystem = (id: string) =>
  useQuery({ queryKey: ['system', id], queryFn: () => commands.getSystem(id) });

/** Preview of switching the campaign to `systemId`; idle until one is chosen. */
export const useSwitchPreview = (systemId: string | null) =>
  useQuery({
    queryKey: ['switch-preview', systemId],
    queryFn: () => commands.previewSystemSwitch(systemId!),
    enabled: systemId !== null,
  });

/** Mutation that refreshes the library lists (and the picker of the Start screen) afterwards. */
function useLibraryMutation<V, R>(run: (variables: V) => Promise<R>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: run,
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ['systems'] }),
        queryClient.invalidateQueries({ queryKey: ['system'] }),
      ]),
  });
}

export const useImportSystem = () =>
  useLibraryMutation((path: string) => commands.importSystem(path));

export const useDuplicateSystem = () =>
  useLibraryMutation(({ id, newId, newName }: { id: string; newId: string; newName: string }) =>
    commands.duplicateSystem(id, newId, newName),
  );

export const useRemoveSystem = () => useLibraryMutation((id: string) => commands.removeSystem(id));

export const useSaveSystem = () =>
  useLibraryMutation((system: GameSystem_Deserialize) => commands.saveSystem(system));

export const useExportSystem = () =>
  useMutation({
    mutationFn: ({ id, destPath }: { id: string; destPath: string }) =>
      commands.exportSystem(id, destPath),
  });

/** Switching changes what every NPC shows, so everything the campaign caches is refreshed. */
export function useSwitchSystem() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (systemId: string) => commands.switchCampaignSystem(systemId),
    onSuccess: async (campaign) => {
      queryClient.setQueryData(campaignQuery.queryKey, campaign);
      await Promise.all(
        ['campaign', 'campaign-system', 'entities', 'entity', 'switch-preview'].map((key) =>
          queryClient.invalidateQueries({ queryKey: [key] }),
        ),
      );
    },
  });
}
