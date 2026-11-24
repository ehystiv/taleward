import { fireEvent, screen, waitFor } from '@testing-library/react';
import { commands, type HistoryStatus } from '../../bindings';
import { useToastStore } from '../../components/toast-store';
import { noteBuilder } from '../../test/builders';
import { installFakeCore } from '../../test/fakeCore';
import { renderWithProviders } from '../../test/renderWithProviders';

vi.mock('../../bindings');
vi.mock('@tauri-apps/plugin-dialog');
vi.mock('@tauri-apps/api/path', () => ({
  documentDir: () => Promise.resolve('/docs'),
  join: (...parts: string[]) => Promise.resolve(parts.join('/')),
}));

const undoButton = () => screen.getByRole('button', { name: 'Undo' });
const redoButton = () => screen.getByRole('button', { name: 'Redo' });
const toasts = () => useToastStore.getState().toasts.map((t) => t.text);
const keys = (init: KeyboardEventInit) => fireEvent.keyDown(document.body, init);

async function renderNotes(history: HistoryStatus) {
  const core = installFakeCore({ history, entities: [noteBuilder({ name: 'Smuggler tunnels' })] });
  vi.mocked(commands.undoChange).mockImplementation(async () => {
    core.entities = [];
    core.history = { canUndo: false, canRedo: true };
    return true;
  });
  vi.mocked(commands.redoChange).mockResolvedValue(true);
  await renderWithProviders('/campaign/notes');
  await screen.findByRole('button', { name: 'Smuggler tunnels' });
  return core;
}

describe('undo and redo', () => {
  beforeEach(() => useToastStore.setState({ toasts: [] }));

  it.each([
    [{ canUndo: true, canRedo: false }, true, false],
    [{ canUndo: false, canRedo: true }, false, true],
    [{ canUndo: false, canRedo: false }, false, false],
  ])('enables the buttons from %j', async (history, undo, redo) => {
    await renderNotes(history);

    await waitFor(() => expect(undoButton().hasAttribute('disabled')).toBe(!undo));
    expect(redoButton().hasAttribute('disabled')).toBe(!redo);
  });

  it('reloads the screen, confirms and updates the buttons after an undo', async () => {
    await renderNotes({ canUndo: true, canRedo: false });
    await waitFor(() => expect(undoButton()).toBeEnabled());

    fireEvent.click(undoButton());

    await waitFor(() => expect(toasts()).toContain('Last change undone'));
    expect(screen.queryByRole('button', { name: 'Smuggler tunnels' })).not.toBeInTheDocument();
    await waitFor(() => expect(redoButton()).toBeEnabled());
    expect(undoButton()).toBeDisabled();
  });

  it('confirms a redo', async () => {
    await renderNotes({ canUndo: false, canRedo: true });
    await waitFor(() => expect(redoButton()).toBeEnabled());

    fireEvent.click(redoButton());

    await waitFor(() => expect(toasts()).toContain('Change redone'));
    expect(commands.redoChange).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['Ctrl+Z', { key: 'z', ctrlKey: true }, 'undoChange'],
    ['Cmd+Z', { key: 'z', metaKey: true }, 'undoChange'],
    ['Ctrl+Shift+Z', { key: 'Z', ctrlKey: true, shiftKey: true }, 'redoChange'],
    ['Ctrl+Y', { key: 'y', ctrlKey: true }, 'redoChange'],
  ] as const)('%s runs %s', async (_name, init, command) => {
    await renderNotes({ canUndo: true, canRedo: true });
    await waitFor(() => expect(undoButton()).toBeEnabled());

    keys(init);

    await waitFor(() => expect(commands[command]).toHaveBeenCalledTimes(1));
  });

  it('ignores the shortcut when there is nothing to undo', async () => {
    await renderNotes({ canUndo: false, canRedo: false });
    await waitFor(() => expect(commands.historyStatus).toHaveBeenCalled());

    keys({ key: 'z', ctrlKey: true });

    expect(commands.undoChange).not.toHaveBeenCalled();
  });

  it('runs one step at a time', async () => {
    await renderNotes({ canUndo: true, canRedo: true });
    await waitFor(() => expect(undoButton()).toBeEnabled());
    let finish = () => {};
    vi.mocked(commands.undoChange).mockReturnValue(
      new Promise((resolve) => (finish = () => resolve(true))),
    );

    keys({ key: 'z', ctrlKey: true });
    keys({ key: 'z', ctrlKey: true });
    keys({ key: 'y', ctrlKey: true });
    finish();

    await waitFor(() => expect(toasts()).toContain('Last change undone'));
    expect(commands.undoChange).toHaveBeenCalledTimes(1);
    expect(commands.redoChange).not.toHaveBeenCalled();
  });

  it('shows the error and keeps the screen when the core fails', async () => {
    await renderNotes({ canUndo: true, canRedo: false });
    await waitFor(() => expect(undoButton()).toBeEnabled());
    vi.mocked(commands.undoChange).mockRejectedValue({ kind: 'Database', detail: 'locked' });

    fireEvent.click(undoButton());

    await waitFor(() => expect(toasts()).toEqual(['Something went wrong: locked']));
    expect(screen.getByRole('button', { name: 'Smuggler tunnels' })).toBeInTheDocument();
  });

  it('says nothing when the core had nothing to undo', async () => {
    await renderNotes({ canUndo: true, canRedo: false });
    await waitFor(() => expect(undoButton()).toBeEnabled());
    vi.mocked(commands.undoChange).mockResolvedValue(false);

    fireEvent.click(undoButton());

    await waitFor(() => expect(commands.undoChange).toHaveBeenCalled());
    expect(toasts()).toEqual([]);
  });
});
