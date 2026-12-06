import { act, fireEvent, screen } from '@testing-library/react';
import { registerFlusher } from '../features/entities/autosave';
import { renderWithQuery } from '../test/renderWithQuery';
import { CloseGuard, SAVE_WAIT_MS } from './CloseGuard';

type CloseHandler = (event: { preventDefault: () => void }) => Promise<void>;

const window_ = vi.hoisted(() => ({
  handler: null as null | CloseHandler,
  unlisten: vi.fn(),
  unminimize: vi.fn(() => Promise.resolve()),
  setFocus: vi.fn(() => Promise.resolve()),
}));
vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: () => ({
    onCloseRequested: (handler: CloseHandler) => {
      window_.handler = handler;
      return Promise.resolve(window_.unlisten);
    },
    unminimize: window_.unminimize,
    setFocus: window_.setFocus,
  }),
}));

/** Asks the window to close; `done` settles when the handler has decided. */
const requestClose = () => {
  const preventDefault = vi.fn();
  const done = window_.handler!({ preventDefault });
  return { preventDefault, done };
};

const answer = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

const unregisters: (() => void)[] = [];
const register = (flush: Parameters<typeof registerFlusher>[0]) =>
  unregisters.push(registerFlusher(flush));

beforeEach(() => {
  renderWithQuery(<CloseGuard />);
});

afterEach(() => {
  unregisters.splice(0).forEach((unregister) => unregister());
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe('CloseGuard', () => {
  it('lets the window close once every pending save is done', async () => {
    const flush = vi.fn().mockResolvedValue(true);
    register(flush);

    const { preventDefault, done } = requestClose();
    await done;

    expect(flush).toHaveBeenCalled();
    expect(preventDefault).not.toHaveBeenCalled();
  });

  it('asks before closing when a save failed, and closes on "Close anyway"', async () => {
    register(() => Promise.resolve(false));

    const { preventDefault, done } = requestClose();
    await screen.findByRole('alertdialog', { name: 'Close anyway?' });
    answer('Close anyway');
    await done;

    expect(preventDefault).not.toHaveBeenCalled();
  });

  it('keeps the window open on "Keep open"', async () => {
    register(() => Promise.resolve(false));

    const { preventDefault, done } = requestClose();
    await screen.findByRole('alertdialog');
    answer('Keep open');
    await done;

    expect(preventDefault).toHaveBeenCalled();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it.each([
    ['rejects', () => Promise.reject(new Error('disk full'))],
    [
      'throws',
      () => {
        throw new Error('boom');
      },
    ],
  ])('asks when a pending write %s', async (_name, flush) => {
    register(flush);

    const { done } = requestClose();
    await screen.findByRole('alertdialog');
    answer('Keep open');
    await done;
  });

  it('shows the window before it asks', async () => {
    register(() => false);

    const { done } = requestClose();
    await screen.findByRole('alertdialog');
    answer('Keep open');
    await done;

    expect(window_.unminimize).toHaveBeenCalled();
    expect(window_.setFocus).toHaveBeenCalled();
  });

  it('says it is still working, not that changes are lost, after waiting too long', async () => {
    vi.useFakeTimers();
    register(() => new Promise(() => {}));

    const { done } = requestClose();
    await act(() => vi.advanceTimersByTimeAsync(SAVE_WAIT_MS));
    expect(screen.getByText(/Taleward is still working/)).toBeInTheDocument();
    answer('Keep open');
    await done;
  });

  it('says changes are not saved when a save failed', async () => {
    register(() => false);

    const { done } = requestClose();
    expect(await screen.findByText(/Some changes are not saved/)).toBeInTheDocument();
    answer('Keep open');
    await done;
  });

  it('ignores a second request while the first is still saving', async () => {
    let finish!: (ok: boolean) => void;
    register(() => new Promise<boolean>((resolve) => (finish = resolve)));
    const first = requestClose();

    const second = requestClose();
    await second.done;
    finish(true);
    await first.done;

    expect(second.preventDefault).toHaveBeenCalled();
    expect(first.preventDefault).not.toHaveBeenCalled();
  });

  it('keeps the window open when it unmounts while asking', async () => {
    register(() => Promise.resolve(false));
    const { unmount } = renderWithQuery(<CloseGuard />);

    const { preventDefault, done } = requestClose();
    await screen.findByRole('alertdialog', { name: 'Close anyway?' });
    unmount();
    await done;

    expect(preventDefault).toHaveBeenCalled();
  });

  it('stops listening when it unmounts', async () => {
    const { unmount } = renderWithQuery(<CloseGuard />);

    unmount();

    await vi.waitFor(() => expect(window_.unlisten).toHaveBeenCalled());
  });
});
