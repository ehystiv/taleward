import { act, renderHook } from '@testing-library/react';
import { createQueryClient } from '../../app/queryClient';
import { registerFlusher, saveAllPending, useAutosave } from './autosave';

const queryClient = createQueryClient();

describe('saveAllPending', () => {
  it('submits text still waiting for its delay', async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    const { result } = renderHook(() => useAutosave(save));
    act(() => result.current.schedule('draft'));

    const saved = await saveAllPending(queryClient);

    expect(save).toHaveBeenCalledWith('draft');
    expect(saved).toBe(true);
  });

  it('reports a failed save', async () => {
    const save = vi.fn().mockRejectedValue(new Error('disk full'));
    const { result } = renderHook(() => useAutosave(save));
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

  it('forgets a screen that has gone', async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    const { result, unmount } = renderHook(() => useAutosave(save));
    act(() => result.current.schedule('draft'));
    unmount();
    save.mockClear();

    await saveAllPending(queryClient);

    expect(save).not.toHaveBeenCalled();
  });
});
