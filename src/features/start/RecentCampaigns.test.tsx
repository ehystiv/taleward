import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { documentDir } from '@tauri-apps/api/path';
import { commands, type RecentCampaign } from '../../bindings';
import { useToastStore } from '../../components/toast-store';
import { campaignFixture } from '../../test/fixtures';
import { renderWithProviders } from '../../test/renderWithProviders';

vi.mock('../../bindings');
vi.mock('@tauri-apps/plugin-dialog');
vi.mock('@tauri-apps/api/path', () => ({
  documentDir: vi.fn(),
  join: vi.fn((...parts: string[]) => Promise.resolve(parts.join('/'))),
}));

const lantern: RecentCampaign = {
  path: '/games/Lantern',
  name: 'The Drowned Lantern',
  openedAt: '2026-11-20T12:00:00Z',
  exists: true,
};
const ashes: RecentCampaign = {
  path: '/backup/Ashes',
  name: 'Ashes of the North',
  openedAt: '2026-10-01T10:00:00Z',
  exists: false,
};

async function renderStart(recent: RecentCampaign[]) {
  vi.mocked(commands.getCampaign).mockResolvedValue(null);
  vi.mocked(commands.listSystems).mockResolvedValue({ systems: [], broken: [] });
  vi.mocked(commands.recentCampaigns).mockResolvedValue(recent);
  vi.mocked(documentDir).mockResolvedValue('/docs');
  const view = await renderWithProviders('/');
  await screen.findByText('/docs/Taleward');
  return view;
}

describe('start page: recent campaigns', () => {
  beforeEach(() => useToastStore.setState({ toasts: [] }));

  it('is hidden when there are none', async () => {
    await renderStart([]);

    expect(screen.queryByRole('heading', { name: 'Recent campaigns' })).not.toBeInTheDocument();
  });

  it('lists them in order, marking a missing folder as not found', async () => {
    await renderStart([lantern, ashes]);

    const rows = await screen.findAllByRole('listitem');

    expect(rows).toHaveLength(2);
    expect(within(rows[0]!).getByText('/games/Lantern')).toBeInTheDocument();
    expect(within(rows[1]!).getByText('Not found')).toBeInTheDocument();
    expect(within(rows[1]!).getByRole('button', { name: /^Ashes of the North/ })).toBeDisabled();
  });

  it('formats the date in the active locale', async () => {
    await renderStart([lantern]);

    const row = (await screen.findAllByRole('listitem'))[0]!;

    expect(row).toHaveTextContent(/Nov 20, 2026/);
  });

  it('opens a campaign with a click and goes to it', async () => {
    vi.mocked(commands.openCampaign).mockResolvedValue(campaignFixture);
    const { router } = await renderStart([lantern]);

    fireEvent.click(await screen.findByRole('button', { name: /^The Drowned Lantern/ }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/campaign'));
    expect(commands.openCampaign).toHaveBeenCalledWith('/games/Lantern');
    await waitFor(() => expect(commands.recentCampaigns).toHaveBeenCalledTimes(2));
  });

  it('reports a failed automatic backup without blocking the opening', async () => {
    vi.mocked(commands.openCampaign).mockResolvedValue(campaignFixture);
    vi.mocked(commands.backupWarning).mockResolvedValue('disk full');
    const { router } = await renderStart([lantern]);

    fireEvent.click(await screen.findByRole('button', { name: /^The Drowned Lantern/ }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/campaign'));
    expect(useToastStore.getState().toasts.map((t) => t.text)).toEqual([
      'The automatic backup could not be made: disk full',
    ]);
  });

  it('shows the error when the campaign cannot be opened', async () => {
    vi.mocked(commands.openCampaign).mockRejectedValue({ kind: 'NotACampaign' });
    await renderStart([lantern]);

    fireEvent.click(await screen.findByRole('button', { name: /^The Drowned Lantern/ }));

    expect(await screen.findByRole('alert')).toHaveTextContent('No campaign found in this folder.');
  });

  it('removes an entry from the list and reloads it', async () => {
    vi.mocked(commands.removeRecentCampaign).mockResolvedValue(null);
    await renderStart([lantern, ashes]);

    fireEvent.click(
      await screen.findByRole('button', { name: 'Remove Ashes of the North from the list' }),
    );
    vi.mocked(commands.recentCampaigns).mockResolvedValue([lantern]);

    await waitFor(() => expect(screen.getAllByRole('listitem')).toHaveLength(1));
    expect(commands.removeRecentCampaign).toHaveBeenCalledWith('/backup/Ashes');
  });
});
