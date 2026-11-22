import { queryOptions, useQuery } from '@tanstack/react-query';
import { commands, type EntityInput, type RelationKind } from '../../bindings';
import { useCoreMutation } from '../entities/api';

export const factionMembersQuery = (factionId: string) =>
  queryOptions({
    queryKey: ['faction-members', factionId],
    queryFn: () => commands.factionMembers(factionId),
  });

export const factionRelationsQuery = (factionId: string) =>
  queryOptions({
    queryKey: ['faction-relations', factionId],
    queryFn: () => commands.factionRelations(factionId),
  });

export const useFactionMembers = (factionId: string) => useQuery(factionMembersQuery(factionId));
export const useFactionRelations = (factionId: string) =>
  useQuery(factionRelationsQuery(factionId));

// Memberships and relations are links, so they also change Referenced by, search and the
// links an open entity form holds.
const linkKeys = [['backlinks'], ['entity'], ['search']];
const memberKeys = [['faction-members'], ...linkKeys];
const relationKeys = [['faction-relations'], ...linkKeys];

export const useAddFactionMembers = (factionId: string) =>
  useCoreMutation((npcIds: string[]) => commands.addFactionMembers(factionId, npcIds), memberKeys);

export const useRemoveFactionMember = (factionId: string) =>
  useCoreMutation((npcId: string) => commands.removeFactionMember(factionId, npcId), memberKeys);

export const useSetMemberRole = (factionId: string) =>
  useCoreMutation(
    ({ npcId, role }: { npcId: string; role: string }) =>
      commands.setFactionMemberRole(factionId, npcId, role),
    memberKeys,
  );

export const useCreateFactionMember = (factionId: string) =>
  useCoreMutation(
    (input: EntityInput) => commands.createFactionMember(factionId, input),
    [['entities'], ...memberKeys],
  );

export const useSetRelation = (factionId: string) =>
  useCoreMutation(
    ({ otherId, kind }: { otherId: string; kind: RelationKind | null }) =>
      commands.setFactionRelation(factionId, otherId, kind),
    relationKeys,
  );
