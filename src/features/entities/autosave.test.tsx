import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { act, cleanup, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { createQueryClient } from '../../app/queryClient';
import { registerFlusher, saveAllPending, useAutosave } from './autosave';

let queryClient: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
);
const mount = (save: (value: string) => Promise<unknown>) =>
  renderHook(() => useAutosave(save), { wrapper });

beforeEach(() => {
  queryClient = createQueryClient();
});

// Saves that failed as their screen went away outlive it; a new campaign drops them.
afterEach(async () => {
  cleanup();
  await act(async () => {});
  queryClient.setQueryData(['campaign'], { id: 'next test' });
  await saveAllPending(queryClient);
});

describe('saveAllPending', () => {
  it('submits text still waiting for its delay', async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    const { result } = mount(save);
    act(() => result.current.schedule('draft'));

    const saved = await saveAllPending(queryClient);

    expect(save).toHaveBeenCalledWith('draft');
    expect(saved).toBe(true);
  });

  it('reports a failed save', async () => {
    const { result } = mount(vi.fn().mockRejectedValue(new Error('disk full')));
    act(() => result.current.schedule('draft'));

    expect(await saveAllPending(queryClient)).toBe(false);
  });

  it('waits for writes registered by other screens', async () => {
    let finished = false;
    const unregister = registerFlusher(() => Promise.resolve().then(() => (finished = true)));

    await saveAllPending(queryClient);

    expect(finished).toBe(true);
    unregister();
  });

  it.each([
    ['says false', () => false, false],
    ['rejects', () => Promise.reject(new Error('no')), false],
    [
      'throws',
      () => {
        throw new Error('no');
      },
      false,
    ],
    ['says nothing', () => undefined, true],
  ])('a flusher that %s gives %s', async (_name, flush, expected) => {
    const unregister = registerFlusher(flush);

    expect(await saveAllPending(queryClient)).toBe(expected);
    unregister();
  });

  it('takes the focus off the field being edited so it saves on blur', async () => {
    const field = document.body.appendChild(document.createElement('input'));
    const onBlur = vi.fn();
    field.addEventListener('blur', onBlur);
    field.focus();

    await saveAllPending(queryClient);

    expect(onBlur).toHaveBeenCalled();
    field.remove();
  });

  it('waits for and reports any write, not only autosaves', async () => {
    const failing = queryClient.getMutationCache().build(queryClient, {
      mutationFn: () => Promise.reject(new Error('no')),
    });
    const unregister = registerFlusher(() => failing.execute(undefined).catch(() => {}));

    expect(await saveAllPending(queryClient)).toBe(false);
    unregister();
  });
});

describe('a save that failed as its screen went away', () => {
  const failOnce = () =>
    vi.fn().mockRejectedValueOnce(new Error('disk full')).mockResolvedValue(undefined);

  async function goAway(save: ReturnType<typeof failOnce>) {
    const { result, unmount } = mount(save);
    act(() => result.current.schedule('draft'));
    unmount();
    await act(async () => {});
  }

  it('is retried when the window closes, then forgotten', async () => {
    const save = failOnce();
    await goAway(save);

    expect(await saveAllPending(queryClient)).toBe(true);
    expect(await saveAllPending(queryClient)).toBe(true);

    expect(save).toHaveBeenCalledTimes(2);
  });

  it('keeps failing the close while it cannot be saved', async () => {
    const save = vi.fn().mockRejectedValue(new Error('disk full'));
    await goAway(save);

    expect(await saveAllPending(queryClient)).toBe(false);
  });

  it('is dropped when another campaign is open', async () => {
    queryClient.setQueryData(['campaign'], { id: 'one' });
    const save = failOnce();
    await goAway(save);
    queryClient.setQueryData(['campaign'], { id: 'two' });

    expect(await saveAllPending(queryClient)).toBe(true);
    expect(save).toHaveBeenCalledTimes(1);
  });
});
