import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { commands, type Backup } from '../../bindings';
import { useToastStore } from '../../components/toast-store';
import { campaignFixture } from '../../test/fixtures';
import { installFakeCore } from '../../test/fakeCore';
import { renderWithProviders } from '../../test/renderWithProviders';
import { registerFlusher } from '../entities/autosave';
import { setRestoring } from './restoreStore';

vi.mock('../../bindings');
vi.mock('@tauri-apps/plugin-dialog');
vi.mock('@tauri-apps/api/path', () => ({
  documentDir: vi.fn(() => Promise.resolve('/docs')),
  join: vi.fn((...parts: string[]) => Promise.resolve(parts.join('/'))),
}));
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
  afterEach(() => setRestoring(false));

  it('lists the backups with their kind and size, and how many are kept', async () => {
    await renderPage([manual, safety]);

    const rows = await screen.findAllByRole('listitem');

    expect(rows).toHaveLength(2);
    expect(within(rows[0]!).getByText('manual')).toBeInTheDocument();
    expect(within(rows[0]!).getByText(/412/)).toBeInTheDocument();
    expect(within(rows[1]!).getByText('before a restore (safety copy)')).toBeInTheDocument();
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

  it('goes to the Start screen when a failed restore left no campaign open', async () => {
    vi.mocked(commands.restoreBackup).mockRejectedValue({ kind: 'Io', detail: 'locked' });
    const { router } = await renderPage([manual]);
    vi.mocked(commands.getCampaign).mockResolvedValue(null);

    fireEvent.click(await screen.findByRole('button', { name: /^Restore the backup of/ }));
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByText('Restore'));

    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
  });

  it('blocks the window while the restore runs, so nothing can be opened or saved', async () => {
    let finish: (campaign: typeof campaignFixture) => void = () => {};
    vi.mocked(commands.restoreBackup).mockReturnValue(new Promise((resolve) => (finish = resolve)));
    await renderPage([manual]);

    fireEvent.click(await screen.findByRole('button', { name: /^Restore the backup of/ }));
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByText('Restore'));

    expect(await screen.findByRole('alertdialog', { name: 'Restoring the backup…' })).toBeVisible();
    expect(screen.queryByRole('link', { name: 'Idea' })).not.toBeInTheDocument();
    finish(campaignFixture);
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
  });

  it('ignores Ctrl+K and F1 while restoring, and keeps the dialog when the page is left', async () => {
    let finish: (campaign: typeof campaignFixture) => void = () => {};
    vi.mocked(commands.restoreBackup).mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const { router } = await renderPage([manual]);
    fireEvent.click(await screen.findByRole('button', { name: /^Restore the backup of/ }));
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByText('Restore'));
    await screen.findByRole('alertdialog', { name: 'Restoring the backup…' });

    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    fireEvent.keyDown(window, { key: 'k', metaKey: true });
    fireEvent.keyDown(window, { key: 'F1' });
    await act(async () => void router.navigate({ to: '/campaign/idea' }));

    expect(screen.queryByRole('combobox', { name: 'Search everything' })).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Help' })).not.toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/campaign/settings/backups');
    expect(screen.getByRole('alertdialog', { name: 'Restoring the backup…' })).toBeVisible();
    finish(campaignFixture);
    await waitFor(() => expect(router.state.location.pathname).toBe('/campaign'));
  });

  describe('when some changes could not be saved', () => {
    let forget: () => void;
    beforeEach(() => {
      forget = registerFlusher(() => false);
    });
    afterEach(() => forget());

    async function askRestore() {
      vi.mocked(commands.restoreBackup).mockResolvedValue(campaignFixture);
      await renderPage([manual]);
      fireEvent.click(await screen.findByRole('button', { name: /^Restore the backup of/ }));
      fireEvent.click(within(await screen.findByRole('alertdialog')).getByText('Restore'));
      return screen.findByRole('alertdialog', { name: 'Restore anyway?' });
    }

    it('restores anyway once the GM confirms', async () => {
      const dialog = await askRestore();
      expect(dialog).toHaveTextContent('Some changes could not be saved and will be lost.');

      fireEvent.click(within(dialog).getByText('Restore anyway'));

      await waitFor(() => expect(commands.restoreBackup).toHaveBeenCalledWith(null, manual.file));
    });

    it('does nothing when the GM keeps editing', async () => {
      const dialog = await askRestore();

      fireEvent.click(within(dialog).getByText('Cancel'));

      await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
      expect(commands.restoreBackup).not.toHaveBeenCalled();
    });
  });

  it('shows the restored scratchpad, not the cached text of the old state', async () => {
    const text = (body: string) => ({
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: body }] }],
    });
    const core = installFakeCore();
    core.scratchpad = text('old idea') as never;
    vi.mocked(commands.listBackups).mockResolvedValue([manual]);
    vi.mocked(commands.backupWarning).mockResolvedValue(null);
    vi.mocked(commands.restoreBackup).mockImplementation(() => {
      core.scratchpad = text('restored idea') as never;
      return Promise.resolve(campaignFixture);
    });
    const { router } = await renderWithProviders('/campaign/idea');
    expect(await screen.findByRole('textbox', { name: 'Scratchpad' })).toHaveTextContent(
      'old idea',
    );
    await router.navigate({ to: '/campaign/settings/backups' });

    fireEvent.click(await screen.findByRole('button', { name: /^Restore the backup of/ }));
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByText('Restore'));
    await waitFor(() => expect(router.state.location.pathname).toBe('/campaign'));
    await router.navigate({ to: '/campaign/idea' });

    expect(await screen.findByRole('textbox', { name: 'Scratchpad' })).toHaveTextContent(
      'restored idea',
    );
  });
});
