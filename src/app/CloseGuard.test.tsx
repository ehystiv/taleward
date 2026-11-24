import { act, fireEvent, screen } from '@testing-library/react';
import { registerFlusher } from '../features/entities/autosave';
import { renderWithQuery } from '../test/renderWithQuery';
import { CloseGuard, SAVE_WAIT_MS } from './CloseGuard';

type CloseHandler = (event: { preventDefault: () => void }) => Promise<void>;

const window_ = vi.hoisted(() => ({ handler: null as null | CloseHandler, unlisten: vi.fn() }));
vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: () => ({
    onCloseRequested: (handler: CloseHandler) => {
      window_.handler = handler;
      return Promise.resolve(window_.unlisten);
    },
  }),
}));

/** Asks the window to close; `done` settles when the handler has decided. */
const requestClose = () => {
  const preventDefault = vi.fn();
  const done = window_.handler!({ preventDefault });
  return { preventDefault, done };
};

const answer = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  renderWithQuery(<CloseGuard />);
});

afterEach(() => vi.useRealTimers());

describe('CloseGuard', () => {
  it('lets the window close once every pending save is done', async () => {
    const flush = vi.fn().mockResolvedValue(true);
    const unregister = registerFlusher(flush);

    const { preventDefault, done } = requestClose();
    await done;

    expect(flush).toHaveBeenCalled();
    expect(preventDefault).not.toHaveBeenCalled();
    unregister();
  });

  it('asks before closing when a save failed, and closes on "Close anyway"', async () => {
    const unregister = registerFlusher(() => Promise.resolve(false));

    const { preventDefault, done } = requestClose();
    await screen.findByRole('alertdialog', { name: 'Close anyway?' });
    answer('Close anyway');
    await done;

    expect(preventDefault).not.toHaveBeenCalled();
    unregister();
  });

  it('keeps the window open on "Keep open"', async () => {
    const unregister = registerFlusher(() => Promise.resolve(false));

    const { preventDefault, done } = requestClose();
    await screen.findByRole('alertdialog');
    answer('Keep open');
    await done;

    expect(preventDefault).toHaveBeenCalled();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    unregister();
  });

  it('asks after waiting too long for a save', async () => {
    const unregister = registerFlusher(() => new Promise(() => {}));

    const { done } = requestClose();
    await act(() => vi.advanceTimersByTimeAsync(SAVE_WAIT_MS));
    await screen.findByRole('alertdialog');
    answer('Keep open');
    await done;

    unregister();
  });

  it('ignores a second request while the first is still saving', async () => {
    let finish!: (ok: boolean) => void;
    const unregister = registerFlusher(() => new Promise<boolean>((resolve) => (finish = resolve)));
    const first = requestClose();

    const second = requestClose();
    await second.done;
    finish(true);
    await first.done;

    expect(second.preventDefault).toHaveBeenCalled();
    expect(first.preventDefault).not.toHaveBeenCalled();
    unregister();
  });

  it('stops listening when it unmounts', async () => {
    const { unmount } = renderWithQuery(<CloseGuard />);

    unmount();

    await vi.waitFor(() => expect(window_.unlisten).toHaveBeenCalled());
  });
});
