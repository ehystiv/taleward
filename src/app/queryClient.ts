import { MutationCache, QueryClient } from '@tanstack/react-query';
import { historyQuery } from '../features/campaign/history';

/**
 * The one place a client is made: no retries and `networkMode: 'always'`, because the core is
 * local and an offline webview must keep reading and saving. The undo state follows every write.
 */
export function createQueryClient() {
  const queryClient: QueryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, networkMode: 'always' },
      mutations: { networkMode: 'always' },
    },
    mutationCache: new MutationCache({
      onSuccess: () => void queryClient.invalidateQueries({ queryKey: historyQuery.queryKey }),
    }),
  });
  return queryClient;
}
