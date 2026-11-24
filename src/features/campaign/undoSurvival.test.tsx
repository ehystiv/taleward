import type { QueryClient } from '@tanstack/react-query';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { commands } from '../../bindings';
import { useToastStore } from '../../components/toast-store';
import { noteBuilder } from '../../test/builders';
import { pasteText } from '../../test/editor';
import { installFakeCore } from '../../test/fakeCore';
import { mapSummaryBuilder } from '../../test/mapBuilders';
import { renderWithProviders } from '../../test/renderWithProviders';
import { mapDetailBuilder } from '../maps/canvas/mapBuilders';
import { invalidateCampaignData } from './api';

vi.mock('../../bindings');
vi.mock('@tauri-apps/plugin-dialog');
vi.mock('@tauri-apps/api/event', () => ({ listen: () => Promise.resolve(() => {}) }));
vi.mock('../maps/canvas/MapCanvas', () => ({
  MapCanvas: () => <div role="application" aria-label="Map" />,
}));

/** What the screens see after an undo: every campaign query is reloaded. */
const afterUndo = (view: { router: { options: { context: { queryClient: QueryClient } } } }) =>
  act(() => invalidateCampaignData(view.router.options.context.queryClient));

describe('screens when an undo takes their data away', () => {
  beforeEach(() => useToastStore.setState({ toasts: [] }));

  it('closes an open sheet whose entry is gone', async () => {
    const core = installFakeCore({ entities: [noteBuilder({ name: 'Smuggler tunnels' })] });
    const view = await renderWithProviders('/campaign/notes');
    fireEvent.click(await screen.findByRole('button', { name: 'Smuggler tunnels' }));
    await screen.findByRole('dialog', { name: 'Smuggler tunnels' });

    const note = core.entities;
    core.entities = [];
    await afterUndo(view);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    core.entities = note;
    await afterUndo(view);

    // A redo brings the entry back, but not the sheet.
    await screen.findByRole('button', { name: 'Smuggler tunnels' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('keeps the sheet open when a read fails for another reason', async () => {
    installFakeCore({ entities: [noteBuilder({ name: 'Smuggler tunnels' })] });
    const view = await renderWithProviders('/campaign/notes');
    fireEvent.click(await screen.findByRole('button', { name: 'Smuggler tunnels' }));
    await screen.findByRole('dialog', { name: 'Smuggler tunnels' });

    vi.mocked(commands.getEntity).mockRejectedValue({ kind: 'Database', detail: 'busy' });
    await afterUndo(view);

    expect(screen.getByRole('dialog', { name: 'Smuggler tunnels' })).toBeInTheDocument();
  });

  it('stays on the map and shows the error when it cannot be read', async () => {
    installFakeCore();
    vi.mocked(commands.getMap).mockRejectedValue({ kind: 'Database', detail: 'busy' });

    const view = await renderWithProviders('/campaign/map/m1');

    expect(await screen.findByRole('alert')).toHaveTextContent('busy');
    expect(view.router.state.location.pathname).toBe('/campaign/map/m1');
  });

  it('sends an open map back to Map Mode with a message', async () => {
    installFakeCore();
    const detail = mapDetailBuilder({ map: mapSummaryBuilder({ id: 'm1' }) as never });
    vi.mocked(commands.getMap).mockResolvedValue(detail);
    vi.mocked(commands.listMaps).mockResolvedValue([]);
    vi.mocked(commands.mapPanel).mockResolvedValue({
      place: noteBuilder() as never,
      body: null,
      quests: [],
      notes: [],
    });
    const view = await renderWithProviders('/campaign/map/m1');
    await screen.findByRole('application', { name: 'Map' });

    vi.mocked(commands.getMap).mockRejectedValue({ kind: 'NotFound', detail: 'm1' });
    await afterUndo(view);

    await waitFor(() => expect(view.router.state.location.pathname).toBe('/campaign/map'));
    expect(useToastStore.getState().toasts.map((t) => t.text)).toEqual([
      'This map no longer exists.',
    ]);
  });

  it('keeps the text typed in the scratchpad', async () => {
    const core = installFakeCore();
    const view = await renderWithProviders('/campaign/idea');
    const pad = await screen.findByRole('textbox', { name: 'Scratchpad' });
    pasteText(pad, 'The tide stopped.');
    core.scratchpad = null;

    await afterUndo(view);

    expect(screen.getByRole('textbox', { name: 'Scratchpad' })).toHaveTextContent(
      'The tide stopped.',
    );
  });

  it('keeps the text typed in a guided step', async () => {
    installFakeCore();
    const view = await renderWithProviders('/campaign/idea');
    fireEvent.mouseDown(await screen.findByRole('tab', { name: 'Guided path' }));
    await screen.findByRole('list', { name: 'Steps' });
    const field = screen.getAllByRole('textbox')[0] as HTMLInputElement;
    fireEvent.change(field, { target: { value: 'A drowned bell' } });

    await afterUndo(view);

    expect((screen.getAllByRole('textbox')[0] as HTMLInputElement).value).toBe('A drowned bell');
  });
});
