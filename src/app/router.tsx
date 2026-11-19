import type { QueryClient } from '@tanstack/react-query';
import {
  createRootRouteWithContext,
  createRoute,
  createRouter,
  Outlet,
  redirect,
  type RouterHistory,
} from '@tanstack/react-router';
import { AppShell } from '../components/AppShell';
import { EmptySection } from '../components/EmptySection';
import { campaignQuery } from '../features/campaign/api';
import { StartPage } from '../features/start/StartPage';
import { sections } from './sections';

const rootRoute = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  component: Outlet,
});

const startRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  component: StartPage,
});

const campaignRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/campaign',
  // Without an open campaign the shell has nothing to show.
  beforeLoad: async ({ context }) => {
    if (!(await context.queryClient.ensureQueryData(campaignQuery))) throw redirect({ to: '/' });
  },
  component: () => (
    <AppShell>
      <Outlet />
    </AppShell>
  ),
});

const sectionRoutes = sections.map((section) =>
  createRoute({
    getParentRoute: () => campaignRoute,
    ...(section.path === '' ? { path: '/' } : { path: section.path }),
    component: () => <EmptySection section={section} />,
  }),
);

const routeTree = rootRoute.addChildren([startRoute, campaignRoute.addChildren(sectionRoutes)]);

export function createAppRouter(queryClient: QueryClient, history?: RouterHistory) {
  return createRouter({ routeTree, history, context: { queryClient } });
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof createAppRouter>;
  }
}
