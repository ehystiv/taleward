import { fireEvent, screen, waitFor } from '@testing-library/react';
import { commands } from '../../bindings';
import { useToastStore } from '../../components/toast-store';
import { installFakeCore } from '../../test/fakeCore';
import { renderWithQuery } from '../../test/renderWithQuery';
import { pickSavePath } from '../start/pickFile';
import { pickFolder } from '../start/pickFolder';
import { TransferPage } from './TransferPage';

vi.mock('../../bindings');
vi.mock('../start/pickFile');
vi.mock('../start/pickFolder');

async function renderPage() {
  installFakeCore();
  const view = renderWithQuery(<TransferPage />);
  await screen.findByRole('button', { name: 'Export zip…' });
  await waitFor(() => expect(view.queryClient.getQueryData(['campaign'])).toBeTruthy());
  return view;
}

const toasts = () => useToastStore.getState().toasts;

describe('TransferPage', () => {
  beforeEach(() => useToastStore.setState({ toasts: [] }));

  it('exports the zip where the save dialog says and reports the path', async () => {
    vi.mocked(pickSavePath).mockResolvedValue('/out/saga.zip');
    vi.mocked(commands.exportCampaignZip).mockResolvedValue(null);
    await renderPage();

    fireEvent.click(screen.getByRole('button', { name: 'Export zip…' }));

    await waitFor(() => expect(commands.exportCampaignZip).toHaveBeenCalledWith('/out/saga.zip'));
    await waitFor(() => expect(toasts()[0]?.text).toContain('/out/saga.zip'));
    expect(pickSavePath).toHaveBeenCalledWith('The Drowned Lantern.zip', 'Campaign zip', 'zip');
  });

  it('exports Markdown into the chosen folder and reports where it went', async () => {
    vi.mocked(pickFolder).mockResolvedValue('/out');
    vi.mocked(commands.exportMarkdown).mockResolvedValue({
      path: '/out/The Drowned Lantern (markdown)',
      files: 3,
    });
    await renderPage();

    fireEvent.click(screen.getByRole('button', { name: 'Export markdown…' }));

    await waitFor(() => expect(commands.exportMarkdown).toHaveBeenCalledWith('/out'));
    await waitFor(() => expect(toasts()[0]?.text).toContain('(markdown)'));
  });

  it.each([
    ['zip', 'Export zip…', () => vi.mocked(pickSavePath).mockResolvedValue(null)],
    ['Markdown', 'Export markdown…', () => vi.mocked(pickFolder).mockResolvedValue(null)],
  ])('does nothing when the %s destination is not chosen', async (_, button, cancel) => {
    cancel();
    await renderPage();

    fireEvent.click(screen.getByRole('button', { name: button }));

    await waitFor(() => expect(toasts()).toHaveLength(0));
    expect(commands.exportCampaignZip).not.toHaveBeenCalled();
    expect(commands.exportMarkdown).not.toHaveBeenCalled();
  });

  it('disables the button and says so while exporting', async () => {
    vi.mocked(pickSavePath).mockResolvedValue('/out/saga.zip');
    vi.mocked(commands.exportCampaignZip).mockReturnValue(new Promise(() => {}));
    await renderPage();

    fireEvent.click(screen.getByRole('button', { name: 'Export zip…' }));

    expect(await screen.findByRole('button', { name: 'Exporting…' })).toBeDisabled();
  });

  it('reports a failed export as an error toast', async () => {
    vi.mocked(pickSavePath).mockResolvedValue('/out/saga.zip');
    vi.mocked(commands.exportCampaignZip).mockRejectedValue({
      kind: 'InvalidInput',
      detail: 'inside the campaign',
    });
    await renderPage();

    fireEvent.click(screen.getByRole('button', { name: 'Export zip…' }));

    await waitFor(() => expect(toasts()[0]?.tone).toBe('error'));
    expect(toasts()[0]?.text).toContain('inside the campaign');
  });

  it('keeps the other export from starting while one runs', async () => {
    vi.mocked(pickSavePath).mockResolvedValue('/out/saga.zip');
    vi.mocked(commands.exportCampaignZip).mockReturnValue(new Promise(() => {}));
    await renderPage();

    fireEvent.click(screen.getByRole('button', { name: 'Export zip…' }));

    expect(await screen.findByRole('button', { name: 'Export markdown…' })).toBeDisabled();
  });
});
