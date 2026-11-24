import { queryOptions, useQuery } from '@tanstack/react-query';
import { commands } from '../../bindings';
import { useCoreMutation } from '../entities/api';

export const recentCampaignsQuery = queryOptions({
  queryKey: ['recent-campaigns'],
  queryFn: () => commands.recentCampaigns(),
});

export const useRecentCampaigns = () => useQuery(recentCampaignsQuery);

/** Forgets a campaign in the list; its files are never touched. */
export const useRemoveRecentCampaign = () =>
  useCoreMutation(
    (path: string) => commands.removeRecentCampaign(path),
    [recentCampaignsQuery.queryKey],
  );
