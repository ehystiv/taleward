import { MutationObserver, onlineManager, QueryObserver } from '@tanstack/react-query';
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

  describe('while the webview is offline', () => {
    beforeEach(() => onlineManager.setOnline(false));
    afterEach(() => onlineManager.setOnline(true));

    it('still saves', async () => {
      const mutationFn = vi.fn().mockResolvedValue('saved');

      const result = await new MutationObserver(createQueryClient(), { mutationFn }).mutate(
        undefined,
      );

      expect(result).toBe('saved');
    });

    it('still reads', async () => {
      const result = await new QueryObserver(createQueryClient(), {
        queryKey: ['x'],
        queryFn: () => 'read',
      }).refetch();

      expect(result.data).toBe('read');
    });
  });
});
