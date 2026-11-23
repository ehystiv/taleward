import { I18nProvider } from '@lingui/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { i18n } from '../../../app/i18n';
import { useLocaleStore } from '../../../app/locale-store';
import { commands, type PlayerStatus_Serialize } from '../../../bindings';
import { mapSummaryBuilder } from '../../../test/mapBuilders';
import { playerStatusBuilder } from '../../../test/playerBuilders';
import { PlayerWindowButton } from './PlayerWindowButton';
import { useVisibleRectStore } from './visibleRect';

vi.mock('../../../bindings');

const rect = { x: 10, y: 20, w: 300, h: 200 };

async function setup(status: Partial<PlayerStatus_Serialize>, path = '/campaign/map/m1') {
  useLocaleStore.getState().setLocale('en');
  vi.mocked(commands.playerStatus).mockResolvedValue(playerStatusBuilder(status));
  vi.mocked(commands.listMaps).mockResolvedValue([
    mapSummaryBuilder({ id: 'm1', name: 'The Gullet' }),
  ]);
  const root = createRootRoute({ component: PlayerWindowButton });
  const routeTree = root.addChildren([
    createRoute({ getParentRoute: () => root, path: '/' }),
    createRoute({ getParentRoute: () => root, path: '/campaign/map/$mapId' }),
  ]);
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  await router.load();
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <I18nProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </I18nProvider>,
  );
  await screen.findByRole('button', { name: /Player Window/ });
}

// Radix opens the menu on pointer down.
async function openMenu() {
  fireEvent.pointerDown(await screen.findByRole('button', { name: /Player Window/ }), {
    button: 0,
    ctrlKey: false,
  });
}

async function choose(item: string) {
  await openMenu();
  fireEvent.click(await screen.findByRole('menuitem', { name: item }));
}

beforeEach(() => {
  act(() => useVisibleRectStore.getState().setReader(() => rect));
});

describe('PlayerWindowButton', () => {
  it.each<{ status: Partial<PlayerStatus_Serialize>; label: string }>([
    { status: { open: false, mapId: 'm1' }, label: 'Closed' },
    { status: { mapId: 'm1' }, label: 'Showing: The Gullet' },
    { status: { mapId: 'm1', imageShown: true }, label: 'Showing an image' },
    { status: { mapId: 'm1', imageShown: true, blank: true }, label: 'Blank' },
    { status: { mapId: null }, label: 'Open' },
  ])('shows "$label" for $status', async ({ status, label }) => {
    await setup(status);

    expect(await screen.findByText(label)).toBeInTheDocument();
  });

  it('opens the window when it is closed', async () => {
    await setup({ open: false });

    await choose('Open Player Window');

    expect(commands.playerWindowOpen).toHaveBeenCalled();
  });

  it('closes the window when it is open', async () => {
    await setup({});

    await choose('Close Player Window');

    expect(commands.playerWindowClose).toHaveBeenCalled();
  });

  it('shows the map of the open screen to the players', async () => {
    await setup({});

    await choose('Show this map to players');

    expect(commands.playerShowMap).toHaveBeenCalledWith('m1');
  });

  it('sends the visible rectangle of the shown map', async () => {
    await setup({ mapId: 'm1' });

    await choose('Send my view');

    expect(commands.playerSendView).toHaveBeenCalledWith(rect);
  });

  it('fits the shown map', async () => {
    await setup({ mapId: 'm1' });

    await choose('Fit the map for players');

    expect(commands.playerFit).toHaveBeenCalled();
  });

  it('hides the shown image', async () => {
    await setup({ imageShown: true });

    await choose('Hide the shown image');

    expect(commands.playerHideImage).toHaveBeenCalled();
  });

  it.each([
    { blank: false, item: 'Blank the screen', sent: true },
    { blank: true, item: 'Unblank the screen', sent: false },
  ])('toggles the blank screen from blank=$blank', async ({ blank, item, sent }) => {
    await setup({ blank });

    await choose(item);

    expect(commands.playerBlank).toHaveBeenCalledWith(sent);
  });

  it.each([
    { name: 'Show this map to players', path: '/', status: {} },
    { name: 'Send my view', path: '/', status: { mapId: 'm1' } },
    { name: 'Send my view', path: '/campaign/map/m1', status: { mapId: 'other' } },
    { name: 'Fit the map for players', path: '/', status: { mapId: null } },
    { name: 'Hide the shown image', path: '/', status: { imageShown: false } },
  ])('disables "$name" when it does not apply (at $path)', async ({ name, path, status }) => {
    await setup(status, path);

    await openMenu();

    await waitFor(() =>
      expect(screen.getByRole('menuitem', { name })).toHaveAttribute('aria-disabled', 'true'),
    );
  });
});
