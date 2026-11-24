import { useQuery } from '@tanstack/react-query';
import { commands } from '../../bindings';
import { useCoreMutation } from '../entities/api';

// The map panel lists the notes of its place, so it changes with them.
const noteKeys = [['entities'], ['backlinks'], ['map']];

// Under the `entities` key so every entity write also refreshes it.
export const useNotePlaces = (id: string | null) =>
  useQuery({
    queryKey: ['entities', 'note-places', id],
    queryFn: () => commands.notePlaces(id ?? ''),
    enabled: id !== null,
  });

export const useSetNotePlaces = () =>
  useCoreMutation(
    ({ id, placeIds }: { id: string; placeIds: string[] }) => commands.setNotePlaces(id, placeIds),
    noteKeys,
  );
