import type { QueryClient } from '@tanstack/react-query';
import {
  createRootRouteWithContext,
  createRoute,
  lazyRouteComponent,
  createRouter,
  Outlet,
  redirect,
  type RouterHistory,
} from '@tanstack/react-router';
import { AppShell } from '../components/AppShell';
import { campaignQuery } from '../features/campaign/api';
import { DashboardPage } from '../features/dashboard/DashboardPage';
import { PlayerScreen } from '../features/player/PlayerScreen';
import { StartPage } from '../features/start/StartPage';
import { NotesPage } from '../features/notes/NotesPage';
import { CampaignPage } from '../features/settings/CampaignPage';
import { CalendarPage } from '../features/settings/CalendarPage';
import { BackupsPage } from '../features/settings/BackupsPage';
import { TransferPage } from '../features/settings/TransferPage';
import { CurrencyPage } from '../features/settings/CurrencyPage';
import { SettingsLayout } from '../features/settings/SettingsLayout';
import { SystemEditorPage } from '../features/settings/SystemEditor';
import { SystemsPage } from '../features/settings/SystemsPage';
import { MapScreen } from '../features/maps/MapScreen';
import { MapsHome } from '../features/maps/MapsHome';
import { PlacesPage } from '../features/places/PlacesPage';
import { RulesPage } from '../features/rules/RulesPage';
import { NpcsPage } from '../features/npcs/NpcsPage';
import { FactionsPage } from '../features/factions/FactionsPage';
import { IdeaPage } from '../features/idea/IdeaPage';
import { ItemsPage } from '../features/items/ItemsPage';
import { JournalPage } from '../features/journal/JournalPage';
import { QuestsPage } from '../features/quests/QuestsPage';
import { SpellsPage } from '../features/spells/SpellsPage';
import { TrashPage } from '../features/trash/TrashPage';
import { Toaster } from '../components/Toaster';
import { RestoreGate } from '../features/settings/RestoringDialog';

/** Every entity section accepts `?open=<id>` for an entity's sheet and `?new` for the create form. */
const validateOpen = (search: Record<string, unknown>): { open?: string; new?: true } => ({
  ...(typeof search.open === 'string' && { open: search.open }),
  ...((search.new === true || search.new === 'true') && { new: true as const }),
});

const rootRoute = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  component: () => (
    <>
      <Outlet />
      <Toaster />
      <RestoreGate />
    </>
  ),
});

const startRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  component: StartPage,
});

// The table screen: no shell, and it never needs the campaign UI.
const playerRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: 'player',
  component: PlayerScreen,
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

const dashboardRoute = createRoute({
  getParentRoute: () => campaignRoute,
  path: '/',
  component: DashboardPage,
});

const notesRoute = createRoute({
  getParentRoute: () => campaignRoute,
  path: 'notes',
  validateSearch: validateOpen,
  component: NotesPage,
});

const npcsRoute = createRoute({
  getParentRoute: () => campaignRoute,
  path: 'npcs',
  validateSearch: validateOpen,
  component: NpcsPage,
});

const placesRoute = createRoute({
  getParentRoute: () => campaignRoute,
  path: 'places',
  validateSearch: validateOpen,
  component: PlacesPage,
});

const rulesRoute = createRoute({
  getParentRoute: () => campaignRoute,
  path: 'rules',
  validateSearch: validateOpen,
  component: RulesPage,
});

const itemsRoute = createRoute({
  getParentRoute: () => campaignRoute,
  path: 'items',
  validateSearch: validateOpen,
  component: ItemsPage,
});

const questsRoute = createRoute({
  getParentRoute: () => campaignRoute,
  path: 'quests',
  validateSearch: validateOpen,
  component: QuestsPage,
});

const journalRoute = createRoute({
  getParentRoute: () => campaignRoute,
  path: 'journal',
  validateSearch: validateOpen,
  component: JournalPage,
});

const spellsRoute = createRoute({
  getParentRoute: () => campaignRoute,
  path: 'spells',
  validateSearch: validateOpen,
  component: SpellsPage,
});

const factionsRoute = createRoute({
  getParentRoute: () => campaignRoute,
  path: 'factions',
  validateSearch: validateOpen,
  component: FactionsPage,
});

const trashRoute = createRoute({
  getParentRoute: () => campaignRoute,
  path: 'trash',
  component: TrashPage,
});

const settingsRoute = createRoute({
  getParentRoute: () => campaignRoute,
  path: 'settings',
  component: SettingsLayout,
});

// The settings index goes straight to the first page.
const settingsIndexRoute = createRoute({
  getParentRoute: () => settingsRoute,
  path: '/',
  beforeLoad: () => {
    throw redirect({ to: '/campaign/settings/campaign' });
  },
});

const campaignSettingsRoute = createRoute({
  getParentRoute: () => settingsRoute,
  path: 'campaign',
  component: CampaignPage,
});

const systemsRoute = createRoute({
  getParentRoute: () => settingsRoute,
  path: 'systems',
  component: SystemsPage,
});

const calendarRoute = createRoute({
  getParentRoute: () => settingsRoute,
  path: 'calendar',
  component: CalendarPage,
});

const currencyRoute = createRoute({
  getParentRoute: () => settingsRoute,
  path: 'currency',
  component: CurrencyPage,
});

const backupsRoute = createRoute({
  getParentRoute: () => settingsRoute,
  path: 'backups',
  component: BackupsPage,
});

const transferRoute = createRoute({
  getParentRoute: () => settingsRoute,
  path: 'transfer',
  component: TransferPage,
});

const systemEditorRoute = createRoute({
  getParentRoute: () => settingsRoute,
  path: 'systems/$systemId',
  component: SystemEditorPage,
});

// Dev-only smoothness benchmark; the DEV guard removes it from production builds.
const benchmarkRoutes = import.meta.env.DEV
  ? [
      createRoute({
        getParentRoute: () => rootRoute,
        path: 'map-benchmark',
        component: lazyRouteComponent(
          () => import('../features/maps/canvas/benchmark/MapBenchmark'),
        ),
      }),
    ]
  : [];

const ideaRoute = createRoute({
  getParentRoute: () => campaignRoute,
  path: 'idea',
  component: IdeaPage,
});

const mapRoute = createRoute({
  getParentRoute: () => campaignRoute,
  path: 'map',
  component: MapsHome,
});

const mapScreenRoute = createRoute({
  getParentRoute: () => campaignRoute,
  path: 'map/$mapId',
  component: () => <MapScreen mapId={mapScreenRoute.useParams().mapId} />,
});

const routeTree = rootRoute.addChildren([
  startRoute,
  playerRoute,
  ...benchmarkRoutes,
  campaignRoute.addChildren([
    dashboardRoute,
    notesRoute,
    npcsRoute,
    placesRoute,
    rulesRoute,
    itemsRoute,
    spellsRoute,
    factionsRoute,
    questsRoute,
    trashRoute,
    settingsRoute.addChildren([
      settingsIndexRoute,
      campaignSettingsRoute,
      systemsRoute,
      systemEditorRoute,
      calendarRoute,
      currencyRoute,
      backupsRoute,
      transferRoute,
    ]),
    journalRoute,
    mapRoute,
    mapScreenRoute,
    ideaRoute,
  ]),
]);

export function createAppRouter(queryClient: QueryClient, history?: RouterHistory) {
  return createRouter({ routeTree, history, context: { queryClient } });
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof createAppRouter>;
  }
}
