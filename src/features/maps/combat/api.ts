import { queryOptions, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import {
  commands,
  type InitiativeValue_Deserialize,
  type TokenCondition_Deserialize,
} from '../../../bindings';
import { useCoreMutation } from '../../entities/api';
import { useAutosaveMutation } from '../../entities/autosave';

export const encounterQuery = (mapId: string) =>
  queryOptions({ queryKey: ['encounter', mapId], queryFn: () => commands.getEncounter(mapId) });

export const battleNotesQuery = (mapId: string) =>
  queryOptions({
    queryKey: ['battle-notes', mapId],
    queryFn: () => commands.getBattleNotes(mapId),
  });

export const useEncounter = (mapId: string) => useQuery(encounterQuery(mapId));
export const useBattleNotes = (mapId: string) => useQuery(battleNotesQuery(mapId));

// Combat writes are confirmed by `map://changed` events, which refresh the encounter and the tokens.
/** Adds tokens to the initiative; also what dropping a token on the panel calls. */
export const useAddToInitiative = (mapId: string) =>
  useCoreMutation((tokenIds: string[]) => commands.addToInitiative(mapId, tokenIds), []);
export const useAddAllToInitiative = (mapId: string) =>
  useCoreMutation(() => commands.addAllToInitiative(mapId), []);
export const useRemoveFromInitiative = () =>
  useCoreMutation((tokenId: string) => commands.removeFromInitiative(tokenId), []);
export const useSetInitiatives = (mapId: string) =>
  useCoreMutation(
    (values: InitiativeValue_Deserialize[]) => commands.setInitiatives(mapId, values),
    [],
  );
export const useNextTurn = (mapId: string) => useCoreMutation(() => commands.nextTurn(mapId), []);
export const useApplyHpChange = () =>
  useCoreMutation(
    ({ tokenId, delta }: { tokenId: string; delta: number }) =>
      commands.applyHpChange(tokenId, delta),
    [],
  );
export const useSetTokenConditions = () =>
  useCoreMutation(
    ({ tokenId, conditions }: { tokenId: string; conditions: TokenCondition_Deserialize[] }) =>
      commands.setTokenConditions(tokenId, conditions),
    [],
  );
export const useDuplicateCombatant = () =>
  useCoreMutation((tokenId: string) => commands.duplicateCombatant(tokenId), []);
export const useEndEncounter = (mapId: string) =>
  useCoreMutation((reset: boolean) => commands.endEncounter(mapId, reset), []);

/** Saves the notes and keeps the cache current, so they reopen with the latest text. */
export function useSaveBattleNotes(mapId: string) {
  const queryClient = useQueryClient();
  const { mutateAsync } = useAutosaveMutation((text: string) =>
    commands.setBattleNotes(mapId, text),
  );
  return useCallback(
    (text: string) => {
      queryClient.setQueryData(battleNotesQuery(mapId).queryKey, text);
      return mutateAsync(text);
    },
    [queryClient, mutateAsync, mapId],
  );
}
