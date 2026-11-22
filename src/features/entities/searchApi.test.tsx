import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { commands } from '../../bindings';
import { useSearchEntities } from './api';

vi.mock('../../bindings');

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
);

describe('useSearchEntities', () => {
  it('does not query for a blank text', () => {
    renderHook(() => useSearchEntities('   '), { wrapper });

    expect(commands.searchEntities).not.toHaveBeenCalled();
  });

  it('searches with the trimmed text', async () => {
    vi.mocked(commands.searchEntities).mockResolvedValue([]);
    const { result } = renderHook(() => useSearchEntities(' lantern '), { wrapper });

    await waitFor(() => expect(result.current.data).toEqual([]));
    expect(commands.searchEntities).toHaveBeenCalledWith('lantern');
  });
});
