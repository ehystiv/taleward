import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { act, cleanup, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { createQueryClient } from '../../app/queryClient';
import { dropRetainedSaves, registerFlusher, saveAllPending, useAutosave } from './autosave';

let queryClient: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
);
const mount = (save: (value: string) => Promise<unknown>, key = 'note') =>
  renderHook(() => useAutosave(key, save), { wrapper });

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

  it('is dropped when an imported copy with the same id is open in another folder', async () => {
    queryClient.setQueryData(['campaign'], { id: 'one', folder: '/games/a' });
    const save = failOnce();
    await goAway(save);
    queryClient.setQueryData(['campaign'], { id: 'one', folder: '/games/b' });

    expect(await saveAllPending(queryClient)).toBe(true);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('is given up on request, so a restore is not held back by it', async () => {
    const save = vi.fn().mockRejectedValue(new Error('disk full'));
    await goAway(save);

    dropRetainedSaves();

    expect(await saveAllPending(queryClient)).toBe(true);
  });

  it('is superseded by newer text for the same key, from a later mount', async () => {
    const saved: string[] = [];
    const save = vi.fn(async (value: string) => {
      if (value === 'old') throw new Error('disk full');
      saved.push(value);
    });
    const first = mount(save);
    act(() => first.result.current.schedule('old'));
    first.unmount();
    await act(async () => {});

    const second = mount(save);
    act(() => second.result.current.schedule('new'));
    expect(await saveAllPending(queryClient)).toBe(true);
    expect(await saveAllPending(queryClient)).toBe(true);

    expect(saved).toEqual(['new']);
    expect(save).toHaveBeenCalledTimes(2);
  });

  it('does not touch a failed save of another key', async () => {
    const save = failOnce();
    const first = mount(save, 'scratchpad');
    act(() => first.result.current.schedule('draft'));
    first.unmount();
    await act(async () => {});
    const other = mount(vi.fn().mockResolvedValue(undefined), 'guided-1');
    act(() => other.result.current.schedule('text'));

    expect(await saveAllPending(queryClient)).toBe(true);

    expect(save).toHaveBeenCalledTimes(2);
  });

  it('is replaced by a newer failure and then retried with the newer text', async () => {
    const values: string[] = [];
    const save = vi.fn(async (value: string) => {
      values.push(value);
      if (values.length < 3) throw new Error('disk full');
    });
    const first = mount(save);
    act(() => first.result.current.schedule('one'));
    first.unmount();
    await act(async () => {});
    const second = mount(save);
    act(() => second.result.current.schedule('two'));
    second.unmount();
    await act(async () => {});

    await saveAllPending(queryClient);

    expect(values).toEqual(['one', 'two', 'two']);
  });

  it('cannot land after newer text: the shared autosave scope keeps the order', async () => {
    const landed: string[] = [];
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    let failedOnce = false;
    const save = (value: string) =>
      queryClient
        .getMutationCache()
        .build(queryClient, {
          scope: { id: 'autosave' },
          mutationKey: ['autosave'],
          mutationFn: async () => {
            if (value === 'old' && !failedOnce) {
              failedOnce = true;
              throw new Error('disk full');
            }
            if (value === 'old') await gate;
            landed.push(value);
          },
        })
        .execute(undefined);
    const first = mount(save);
    act(() => first.result.current.schedule('old'));
    first.unmount();
    await act(async () => {});

    const closing = saveAllPending(queryClient);
    await act(async () => {}); // the retry is now in flight
    const second = mount(save);
    act(() => second.result.current.schedule('new'));
    void second.result.current.flush();
    release();
    await closing;
    await saveAllPending(queryClient);

    expect(landed).toEqual(['old', 'new']);
  });
});
