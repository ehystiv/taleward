import {
  queryOptions,
  useIsMutating,
  useMutation,
  useQuery,
  useQueryClient,
  type Query,
  type QueryClient,
} from '@tanstack/react-query';
import {
  commands,
  type Calendar,
  type Campaign_Serialize,
  type GameTime,
  type Weather_Deserialize,
} from '../../bindings';
import { t } from '@lingui/core/macro';
import { toast } from '../../components/toast-store';
import { useCoreMutation } from '../entities/api';
import { autosaveScope } from '../entities/autosave';
import { useTradeStore } from '../items/trade/tradeStore';
import { recentCampaignsQuery } from './recent';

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

// Queries about the app and not the open campaign; they survive a campaign change or an undo.
const appWideKeys = ['systems', 'system'];
export const isCampaignScoped = ({ queryKey }: Pick<Query, 'queryKey'>) =>
  !appWideKeys.includes(String(queryKey[0]));

/** Reloads everything the open campaign shows, e.g. after an undo changed it behind the screens. */
export const invalidateCampaignData = (queryClient: QueryClient) =>
  queryClient.invalidateQueries({ predicate: isCampaignScoped });

const CAMPAIGN_CHANGE = ['campaign-change'];

/** Whether a campaign is being opened, created, imported, restored or closed. */
export const useCampaignChanging = () => useIsMutating({ mutationKey: CAMPAIGN_CHANGE }) > 0;

/**
 * Mutation that stores the returned campaign (or null) as the open campaign. It joins the
 * autosave scope, so no save of the previous campaign can run after it.
 */
export function useCampaignMutation<V>(
  run: (variables: V) => Promise<Campaign_Serialize | null | void>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    ...autosaveScope,
    mutationKey: CAMPAIGN_CHANGE,
    mutationFn: run,
    onSuccess: (campaign) => {
      // Open, create and close all end the current campaign's in-memory trade and cached data.
      useTradeStore.getState().clear();
      // Only unobserved queries: the screens that showed the old campaign are gone by now.
      queryClient.removeQueries({
        type: 'inactive',
        predicate: isCampaignScoped,
      });
      queryClient.setQueryData(campaignQuery.queryKey, campaign ?? null);
      // The core moves the campaign to the top of the recent list on open and create.
      void queryClient.invalidateQueries({ queryKey: recentCampaignsQuery.queryKey });
    },
  });
}

export const useCreateCampaign = () =>
  useCampaignMutation(({ parentDir, name, systemId }: CreateInput) =>
    commands.createCampaign(parentDir, name, systemId),
  );

export const useOpenCampaign = () =>
  useCampaignMutation(async (dir: string) => {
    const campaign = await commands.openCampaign(dir);
    // The core opens the campaign even when its automatic backup failed; say so.
    const warning = await commands.backupWarning();
    if (warning) toast.error(t`The automatic backup could not be made: ${warning}`);
    return campaign;
  });

/** Restores a backup of the open campaign (`dir` null) or of a folder, and opens the result. */
export const useRestoreBackup = () =>
  useCampaignMutation(({ dir, file }: { dir: string | null; file: string }) =>
    commands.restoreBackup(dir, file),
  );

export const useCloseCampaign = () => useCampaignMutation(() => commands.closeCampaign());

const campaignKeys = [campaignQuery.queryKey];

export const useRenameCampaign = () =>
  useCoreMutation((name: string) => commands.renameCampaign(name), campaignKeys);

// The Collection counts the background among the uses of an image.
export const useSetBackground = () =>
  useCoreMutation(
    (assetId: string | null) => commands.setBackground(assetId),
    [...campaignKeys, ['assets']],
  );

export const useSetGameTime = () =>
  useCoreMutation((time: GameTime) => commands.setGameTime(time), campaignKeys);

export const useAdvanceTime = () =>
  useCoreMutation((minutes: number) => commands.advanceTime(minutes), campaignKeys);

export const useSetWeather = () =>
  useCoreMutation(
    (weather: Weather_Deserialize | null) => commands.setWeather(weather),
    campaignKeys,
  );

// Dates are rendered with the calendar, so the timeline and entity lists refresh too.
export const useSetCalendar = () =>
  useCoreMutation(
    (calendar: Calendar) => commands.setCalendar(calendar),
    [...campaignKeys, ['journal-timeline'], ['entities'], ['entity']],
  );

// Values everywhere are shown with the currency, so entity lists and sheets refresh too.
export const useSetCurrency = () =>
  useCoreMutation(
    (currency: string) => commands.setCurrency(currency),
    [...campaignKeys, ['entities'], ['entity']],
  );

interface CreateInput {
  parentDir: string;
  name: string;
  systemId: string;
}
