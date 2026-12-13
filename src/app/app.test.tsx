import { i18n } from '@lingui/core';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { commands } from '../bindings';
import { registerFlusher } from '../features/entities/autosave';
import { campaignFixture } from '../test/fixtures';
import { renderWithProviders } from '../test/renderWithProviders';
import { sections } from './sections';

vi.mock('../bindings');
vi.mock('@tauri-apps/api/event', () => ({ listen: () => Promise.resolve(() => {}) }));
vi.mock('@tauri-apps/api/path', () => ({
  documentDir: () => Promise.resolve('/docs'),
  join: (...parts: string[]) => Promise.resolve(parts.join('/')),
}));

beforeEach(() => {
  vi.mocked(commands.getCampaign).mockResolvedValue(campaignFixture);
  vi.mocked(commands.listSystems).mockResolvedValue({ systems: [], broken: [] });
});

describe('campaign shell', () => {
  it('lists every section and the Trash in the sidebar and marks the current route', async () => {
    await renderWithProviders('/campaign/npcs');
    const nav = screen.getByRole('navigation', { name: 'Sections' });

    expect(within(nav).getAllByRole('link')).toHaveLength(sections.length + 1);
    expect(within(nav).getByRole('link', { name: 'Trash' })).toBeInTheDocument();
    expect(within(nav).getByText('World')).toBeInTheDocument();
    expect(within(nav).getByRole('link', { name: 'NPCs' })).toHaveAttribute('aria-current', 'page');
    expect(within(nav).getByRole('link', { name: 'Quests' })).not.toHaveAttribute('aria-current');
  });

  // The dashboard has its own empty prompts and Idea always shows its scratchpad.
  it.each(
    sections
      .filter((s) => s.path !== 'idea' && s.path !== '')
      .map((s) => [s.to, i18n._(s.empty)] as const),
  )('renders the empty state of %s', async (path, emptyText) => {
    await renderWithProviders(path);

    expect(screen.getByText(emptyText)).toBeInTheDocument();
  });

  it('translates visible labels when switching to Italian', async () => {
    await renderWithProviders('/campaign/quests');

    fireEvent.click(screen.getByRole('button', { name: 'Italiano' }));

    expect(screen.getByRole('link', { name: 'Missioni' })).toBeInTheDocument();
    expect(screen.getByText('Nessuna missione per ora.')).toBeInTheDocument();
  });

  it.each(['Switch campaign', 'Settings'])('names the icon-only %s button', async (name) => {
    await renderWithProviders('/campaign');

    expect(screen.getByRole('button', { name })).toBeInTheDocument();
  });

  it('shows the campaign name and in-game date in the header', async () => {
    await renderWithProviders('/campaign');

    expect(screen.getByText('The Drowned Lantern')).toBeInTheDocument();
    expect(screen.getByText('Monday, 1 January 1, 08:00')).toBeInTheDocument();
  });

  it('redirects to the start page when no campaign is open', async () => {
    vi.mocked(commands.getCampaign).mockResolvedValue(null);

    const { router } = await renderWithProviders('/campaign/npcs');

    expect(router.state.location.pathname).toBe('/');
  });

  it('closes the campaign and returns to the start page from the header', async () => {
    vi.mocked(commands.closeCampaign).mockResolvedValue(null);
    const { router } = await renderWithProviders('/campaign');

    fireEvent.click(screen.getByRole('button', { name: 'Switch campaign' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    await waitFor(() => expect(commands.closeCampaign).toHaveBeenCalled());
  });

  it('stays open when a save, such as one kept after its screen left, cannot be done', async () => {
    const forget = registerFlusher(() => false);
    const { router } = await renderWithProviders('/campaign');

    fireEvent.click(screen.getByRole('button', { name: 'Switch campaign' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    await waitFor(() => expect(router.state.location.pathname).toBe('/campaign'));
    expect(commands.closeCampaign).not.toHaveBeenCalled();
    forget();
  });

  it('shows the wordmark on the start page', async () => {
    await renderWithProviders('/');

    expect(screen.getByRole('heading', { name: 'Taleward' })).toBeInTheDocument();
  });
});
