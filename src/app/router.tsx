import {
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  type RouterHistory,
} from '@tanstack/react-router';
import { AppShell } from '../components/AppShell';
import { EmptySection } from '../components/EmptySection';
import { StartPage } from '../features/start/StartPage';
import { sections } from './sections';

const rootRoute = createRootRoute({ component: Outlet });

const startRoute = createRoute({ getParentRoute: () => rootRoute, path: '/', component: StartPage });

const campaignRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/campaign',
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

export function createAppRouter(history?: RouterHistory) {
  return createRouter({ routeTree, history });
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof createAppRouter>;
  }
}
