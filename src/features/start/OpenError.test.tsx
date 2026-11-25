import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { open } from '@tauri-apps/plugin-dialog';
import { documentDir } from '@tauri-apps/api/path';
import { commands, type Backup } from '../../bindings';
import { campaignFixture } from '../../test/fixtures';
import { renderWithProviders } from '../../test/renderWithProviders';

vi.mock('../../bindings');
vi.mock('@tauri-apps/plugin-dialog');
vi.mock('@tauri-apps/api/path', () => ({
  documentDir: vi.fn(),
  join: vi.fn((...parts: string[]) => Promise.resolve(parts.join('/'))),
}));

const backup: Backup = {
  file: '20261123T205800Z-automatic.zip',
  createdAt: '2026-11-23T20:58:00Z',
  kind: 'Automatic',
  sizeBytes: 408_000,
};

async function renderStart(kind = 'DamagedCampaign') {
  vi.mocked(commands.getCampaign).mockResolvedValue(null);
  vi.mocked(commands.listSystems).mockResolvedValue({ systems: [], broken: [] });
  vi.mocked(commands.recentCampaigns).mockResolvedValue([]);
  vi.mocked(documentDir).mockResolvedValue('/docs');
  vi.mocked(open).mockResolvedValue('/games/Lantern');
  vi.mocked(commands.openCampaign).mockRejectedValue({ kind });
  const view = await renderWithProviders('/');
  await screen.findByText('/docs/Taleward');
  fireEvent.click(screen.getByRole('button', { name: 'Choose folder…' }));
  return view;
}

describe('start page: a campaign that does not open', () => {
  it('offers the backups of a damaged campaign and restores the chosen one', async () => {
    vi.mocked(commands.listBackups).mockResolvedValue([backup]);
    vi.mocked(commands.restoreBackup).mockImplementation(async () => {
      vi.mocked(commands.getCampaign).mockResolvedValue(campaignFixture);
      return campaignFixture;
    });
    const { router } = await renderStart();

    fireEvent.click(await screen.findByRole('button', { name: /^Restore the backup of/ }));
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByText('Restore'));

    await waitFor(() => expect(router.state.location.pathname).toBe('/campaign'));
    expect(commands.listBackups).toHaveBeenCalledWith('/games/Lantern');
    expect(commands.restoreBackup).toHaveBeenCalledWith('/games/Lantern', backup.file);
  });

  it('says so when the damaged campaign has no backup', async () => {
    vi.mocked(commands.listBackups).mockResolvedValue([]);
    await renderStart();

    expect(await screen.findByText('This campaign has no backup to restore.')).toBeInTheDocument();
  });

  it('offers the backups of a folder whose database is gone', async () => {
    vi.mocked(commands.listBackups).mockResolvedValue([backup]);
    await renderStart('NotACampaign');

    expect(await screen.findByRole('alert')).toHaveTextContent('No campaign found');
    expect(await screen.findByRole('button', { name: /^Restore the backup of/ })).toBeVisible();
  });

  it('says nothing about backups for a folder that has none and no database', async () => {
    vi.mocked(commands.listBackups).mockResolvedValue([]);
    await renderStart('NotACampaign');

    await screen.findByRole('alert');
    await waitFor(() => expect(commands.listBackups).toHaveBeenCalled());
    expect(screen.queryByText('This campaign has no backup to restore.')).not.toBeInTheDocument();
  });

  it('offers no backups for other errors', async () => {
    await renderStart('Io');

    await screen.findByRole('alert');
    expect(commands.listBackups).not.toHaveBeenCalled();
  });

  it('says where the current files go before restoring over a campaign that cannot open', async () => {
    vi.mocked(commands.listBackups).mockResolvedValue([backup]);
    await renderStart();

    fireEvent.click(await screen.findByRole('button', { name: /^Restore the backup of/ }));

    expect(await screen.findByRole('alertdialog')).toHaveTextContent(/campaign\.damaged-/);
  });
});
