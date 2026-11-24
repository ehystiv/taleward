import { queryOptions, useQuery } from '@tanstack/react-query';
import { commands } from '../../bindings';

// Refreshed by every entity and quest write through the `dashboard` key.
export const dashboardQuery = queryOptions({
  queryKey: ['dashboard'],
  queryFn: () => commands.dashboard(),
});

export const useDashboard = () => useQuery(dashboardQuery);
