import { queryOptions, useQuery } from '@tanstack/react-query';
import { commands } from '../../bindings';
import { useEntities } from '../entities/api';

export const campaignSystemQuery = queryOptions({
  queryKey: ['campaign-system'],
  queryFn: () => commands.getCampaignSystem(),
});

export const useCampaignSystem = () => useQuery(campaignSystemQuery);

/** Weapons/spells and items an NPC can link to. */
export function useLinkTargets() {
  const spells = useEntities('spell').data ?? [];
  const items = useEntities('item').data ?? [];
  return [...spells, ...items];
}
