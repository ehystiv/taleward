import { queryOptions, useQuery } from '@tanstack/react-query';
import { commands } from '../../bindings';
import { useCoreMutation } from '../entities/api';

export const itemHoldersQuery = (itemId: string) =>
  queryOptions({
    queryKey: ['item-holders', itemId],
    queryFn: () => commands.itemHolders(itemId),
  });

/** The NPCs carrying an item; `enabled` lets a menu load them only when it opens. */
export const useItemHolders = (itemId: string, enabled: boolean) =>
  useQuery({ ...itemHoldersQuery(itemId), enabled });

// Assigning is a link, so Referenced by, search and open forms refresh too.
const itemKeys = [['entities'], ['entity'], ['backlinks'], ['search']];
const holderKeys = [['item-holders'], ...itemKeys];

export const useSetInPartyChest = () =>
  useCoreMutation(
    ({ id, inChest }: { id: string; inChest: boolean }) => commands.setInPartyChest(id, inChest),
    itemKeys,
  );

export const useAssignItem = () =>
  useCoreMutation(
    ({ itemId, npcId }: { itemId: string; npcId: string }) => commands.assignItem(itemId, npcId),
    holderKeys,
  );

export const useUnassignItem = () =>
  useCoreMutation(
    ({ itemId, npcId }: { itemId: string; npcId: string }) => commands.unassignItem(itemId, npcId),
    holderKeys,
  );
