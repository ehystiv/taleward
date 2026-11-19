import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { commands, type Campaign_Serialize } from '../../bindings';

export const campaignQuery = queryOptions({
  queryKey: ['campaign'],
  queryFn: () => commands.getCampaign(),
});

const systemsQuery = queryOptions({
  queryKey: ['systems'],
  // Broken library files are shown in Settings, not in the picker.
  queryFn: async () => (await commands.listSystems()).systems,
  // Built-ins never change while the app runs.
  staleTime: Infinity,
});

export const useSystems = () => useQuery(systemsQuery);

export const useCampaign = () => useQuery(campaignQuery);

/** Mutation that stores the returned campaign (or null) as the open campaign. */
function useCampaignMutation<V>(run: (variables: V) => Promise<Campaign_Serialize | null | void>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: run,
    onSuccess: (campaign) => queryClient.setQueryData(campaignQuery.queryKey, campaign ?? null),
  });
}

export const useCreateCampaign = () =>
  useCampaignMutation(({ parentDir, name, systemId }: CreateInput) =>
    commands.createCampaign(parentDir, name, systemId),
  );

export const useOpenCampaign = () =>
  useCampaignMutation((dir: string) => commands.openCampaign(dir));

export const useCloseCampaign = () => useCampaignMutation(() => commands.closeCampaign());

interface CreateInput {
  parentDir: string;
  name: string;
  systemId: string;
}
