import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { commands, type Backup } from '../../bindings';
import { useToastStore } from '../../components/toast-store';
import { campaignFixture } from '../../test/fixtures';
import { installFakeCore } from '../../test/fakeCore';
import { renderWithProviders } from '../../test/renderWithProviders';

vi.mock('../../bindings');
vi.mock('@tauri-apps/api/webview', () => ({
  getCurrentWebview: () => ({ onDragDropEvent: () => Promise.resolve(() => {}) }),
}));

const manual: Backup = {
  file: '20261124T142200Z-manual.zip',
  createdAt: '2026-11-24T14:22:00Z',
  kind: 'Manual',
  sizeBytes: 421_888,
};
const safety: Backup = {
  file: '20261119T210300Z-before-restore.zip',
  createdAt: '2026-11-19T21:03:00Z',
  kind: 'BeforeRestore',
  sizeBytes: 100,
};

async function renderPage(backups: Backup[], warning: string | null = null) {
  installFakeCore();
  vi.mocked(commands.listBackups).mockResolvedValue(backups);
  vi.mocked(commands.backupWarning).mockResolvedValue(warning);
  const view = await renderWithProviders('/campaign/settings/backups');
  await screen.findByRole('heading', { name: 'Backups' });
  return view;
}

const toasts = () => useToastStore.getState().toasts;

describe('BackupsPage', () => {
  beforeEach(() => useToastStore.setState({ toasts: [] }));

  it('lists the backups with their kind and size, and how many are kept', async () => {
    await renderPage([manual, safety]);

    const rows = await screen.findAllByRole('listitem');

    expect(rows).toHaveLength(2);
    expect(within(rows[0]!).getByText('manual')).toBeInTheDocument();
    expect(within(rows[0]!).getByText(/412/)).toBeInTheDocument();
    expect(within(rows[1]!).getByText('before a restore')).toBeInTheDocument();
    expect(screen.getByText(/2 of 10\./)).toBeInTheDocument();
  });

  it('says so when there are no backups', async () => {
    await renderPage([]);

    expect(await screen.findByText(/No backups yet/)).toBeInTheDocument();
    expect(screen.queryByText(/of 10\./)).not.toBeInTheDocument();
  });

  it('makes a backup on request and reloads the list', async () => {
    vi.mocked(commands.createBackup).mockResolvedValue(manual);
    await renderPage([]);
    await screen.findByText(/No backups yet/);
    vi.mocked(commands.listBackups).mockResolvedValue([manual]);

    fireEvent.click(screen.getByRole('button', { name: 'Back up now' }));

    expect(await screen.findAllByRole('listitem')).toHaveLength(1);
    expect(commands.createBackup).toHaveBeenCalled();
  });

  it('shows why the automatic backup failed', async () => {
    await renderPage([], 'disk full');

    expect(await screen.findByRole('alert')).toHaveTextContent('disk full');
  });

  it('asks before restoring, then restores, opens the Dashboard and says so', async () => {
    vi.mocked(commands.restoreBackup).mockResolvedValue(campaignFixture);
    const { router } = await renderPage([manual]);

    fireEvent.click(await screen.findByRole('button', { name: /^Restore the backup of/ }));
    expect(commands.restoreBackup).not.toHaveBeenCalled();
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByText('Restore'));

    await waitFor(() => expect(router.state.location.pathname).toBe('/campaign'));
    expect(commands.restoreBackup).toHaveBeenCalledWith(null, manual.file);
    expect(toasts().map((t) => t.text)).toContain('Backup restored.');
  });

  it('does nothing when the confirmation is cancelled', async () => {
    await renderPage([manual]);

    fireEvent.click(await screen.findByRole('button', { name: /^Restore the backup of/ }));
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByText('Cancel'));

    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(commands.restoreBackup).not.toHaveBeenCalled();
  });

  it('shows the core error and stays on the page when the restore fails', async () => {
    vi.mocked(commands.restoreBackup).mockRejectedValue({
      kind: 'InvalidArchive',
      detail: 'the backup cannot be used',
    });
    const { router } = await renderPage([manual]);

    fireEvent.click(await screen.findByRole('button', { name: /^Restore the backup of/ }));
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByText('Restore'));

    await waitFor(() => expect(toasts()).toHaveLength(1));
    expect(toasts()[0]?.tone).toBe('error');
    expect(router.state.location.pathname).toBe('/campaign/settings/backups');
  });
});
