import { queryOptions, useQuery } from '@tanstack/react-query';
import { commands, type EntityInput, type QuestStatus } from '../../bindings';
import { useCoreMutation } from '../entities/api';

// Under the `entities` key so every entity write also refreshes the chains.
const chainKey = (id: string) => ['entities', 'quest-chain', id];
const chainsKey = ['entities', 'quest-chains'];

const questKeys = [['entities'], ['entity'], ['backlinks'], ['search'], ['dashboard']];

export const useQuestChain = (id: string) =>
  useQuery(queryOptions({ queryKey: chainKey(id), queryFn: () => commands.questChain(id) }));

export const useQuestChains = () =>
  useQuery(queryOptions({ queryKey: chainsKey, queryFn: () => commands.questChains() }));

export const useSetQuestStatus = () =>
  useCoreMutation(
    ({ id, status }: { id: string; status: QuestStatus }) => commands.setQuestStatus(id, status),
    questKeys,
  );

export const useToggleObjective = () =>
  useCoreMutation(
    ({ id, objectiveId }: { id: string; objectiveId: string }) =>
      commands.toggleObjective(id, objectiveId),
    questKeys,
  );

/** Completes a quest; with `nextName` it also creates the follow-up and returns it. */
export const useCompleteQuest = () =>
  useCoreMutation(
    ({ id, nextName }: { id: string; nextName: string | null }) =>
      commands.completeQuest(id, nextName),
    questKeys,
  );

export const useCreateSubQuest = () =>
  useCoreMutation(
    ({ parentId, input }: { parentId: string; input: EntityInput }) =>
      commands.createSubQuest(parentId, input),
    questKeys,
  );
