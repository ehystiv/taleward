import { queryOptions, useQuery } from '@tanstack/react-query';
import { commands } from '../../bindings';

// Under the `entities` key so every entity write also refreshes the trees.
export const usePlaceTree = (id: string) =>
  useQuery(
    queryOptions({
      queryKey: ['entities', 'place-tree', id],
      queryFn: () => commands.placeTree(id),
    }),
  );
