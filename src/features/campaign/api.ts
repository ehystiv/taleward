import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  commands,
  type Calendar,
  type Campaign_Serialize,
  type GameTime,
  type Weather_Deserialize,
} from '../../bindings';
import { useCoreMutation } from '../entities/api';
import { useTradeStore } from '../items/trade/tradeStore';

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
    onSuccess: (campaign) => {
      // Open, create and close all end the current campaign's in-memory trade.
      useTradeStore.getState().clear();
      queryClient.setQueryData(campaignQuery.queryKey, campaign ?? null);
    },
  });
}

export const useCreateCampaign = () =>
  useCampaignMutation(({ parentDir, name, systemId }: CreateInput) =>
    commands.createCampaign(parentDir, name, systemId),
  );

export const useOpenCampaign = () =>
  useCampaignMutation((dir: string) => commands.openCampaign(dir));

export const useCloseCampaign = () => useCampaignMutation(() => commands.closeCampaign());

const campaignKeys = [campaignQuery.queryKey];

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
