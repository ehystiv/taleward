import { documentDir } from '@tauri-apps/api/path';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { commands, type AppError } from '../../bindings';
import { campaignFixture } from '../../test/fixtures';
import { renderWithProviders } from '../../test/renderWithProviders';
import { pickFile } from './pickFile';
import { pickFolder } from './pickFolder';

vi.mock('../../bindings');
vi.mock('./pickFile');
vi.mock('./pickFolder');
vi.mock('@tauri-apps/api/path', () => ({
  documentDir: vi.fn(),
  join: vi.fn((...parts: string[]) => Promise.resolve(parts.join('/'))),
}));

beforeEach(() => {
  vi.mocked(documentDir).mockResolvedValue('/docs');
  vi.mocked(commands.getCampaign).mockResolvedValue(null);
  vi.mocked(commands.listSystems).mockResolvedValue({ systems: [], broken: [] });
  vi.mocked(commands.recentCampaigns).mockResolvedValue([]);
  vi.mocked(pickFile).mockResolvedValue('/in/saga.zip');
  vi.mocked(pickFolder).mockResolvedValue('/games');
});

const importButton = () => screen.findByRole('button', { name: 'Import a zip…' });

describe('ImportZipButton', () => {
  it('imports the zip into the chosen folder, opens it and shows the campaign', async () => {
    vi.mocked(commands.importCampaignZip).mockResolvedValue(campaignFixture);
    const { router } = await renderWithProviders('/');

    fireEvent.click(await importButton());

    await waitFor(() => expect(router.state.location.pathname).toBe('/campaign'));
    expect(commands.importCampaignZip).toHaveBeenCalledWith('/in/saga.zip', '/games');
    expect(commands.openCampaign).not.toHaveBeenCalled();
  });

  it.each([
    ['the zip', () => vi.mocked(pickFile).mockResolvedValue(null)],
    ['the folder', () => vi.mocked(pickFolder).mockResolvedValue(null)],
  ])('does nothing when %s is not chosen', async (_, cancel) => {
    cancel();
    await renderWithProviders('/');

    fireEvent.click(await importButton());

    await waitFor(() => expect(pickFile).toHaveBeenCalled());
    expect(commands.importCampaignZip).not.toHaveBeenCalled();
  });

  it('disables the button and says so while importing', async () => {
    vi.mocked(commands.importCampaignZip).mockReturnValue(new Promise(() => {}));
    await renderWithProviders('/');

    fireEvent.click(await importButton());

    expect(await screen.findByRole('button', { name: 'Importing…' })).toBeDisabled();
  });

  it('disables every other way to open or create a campaign while importing', async () => {
    vi.mocked(commands.recentCampaigns).mockResolvedValue([
      { name: 'Saga', path: '/games/Saga', openedAt: '2026-11-01T10:00:00Z', exists: true },
    ]);
    vi.mocked(commands.importCampaignZip).mockReturnValue(new Promise(() => {}));
    await renderWithProviders('/');
    const recent = await screen.findByRole('button', { name: /^Saga/ });

    fireEvent.click(await importButton());

    await waitFor(() => expect(recent).toBeDisabled());
    expect(screen.getByRole('button', { name: 'Choose folder…' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Create campaign' })).toBeDisabled();
  });

  it.each<[AppError, string]>([
    [
      { kind: 'InvalidArchive', detail: 'unexpected file notes.txt' },
      'not a valid Taleward archive',
    ],
    [{ kind: 'DamagedCampaign' }, 'database is damaged'],
  ])('shows %j as an alert and stays on the Start screen', async (error, message) => {
    vi.mocked(commands.importCampaignZip).mockRejectedValue(error);
    const { router } = await renderWithProviders('/');

    fireEvent.click(await importButton());

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(router.state.location.pathname).toBe('/');
  });
});
