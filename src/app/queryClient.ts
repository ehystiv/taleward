import { MutationCache, QueryClient } from '@tanstack/react-query';
import { historyQuery } from '../features/campaign/history';

/** The one place a client is made: no retries (the core is local) and the undo state follows every write. */
export function createQueryClient() {
  const queryClient: QueryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
    mutationCache: new MutationCache({
      onSuccess: () => void queryClient.invalidateQueries({ queryKey: historyQuery.queryKey }),
    }),
  });
  return queryClient;
}
