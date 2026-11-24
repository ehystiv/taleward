import { MutationObserver } from '@tanstack/react-query';
import { createQueryClient } from './queryClient';

describe('createQueryClient', () => {
  it('refreshes the undo state after every successful write', async () => {
    const queryClient = createQueryClient();
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');

    await new MutationObserver(queryClient, { mutationFn: async () => 1 }).mutate();

    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['history'] });
  });

  it('does not refresh it after a failed write', async () => {
    const queryClient = createQueryClient();
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');

    await new MutationObserver(queryClient, {
      mutationFn: () => Promise.reject(new Error('no')),
    })
      .mutate()
      .catch(() => {});

    expect(invalidate).not.toHaveBeenCalled();
  });
});
