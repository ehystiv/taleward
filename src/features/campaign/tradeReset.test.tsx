import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { commands } from '../../bindings';
import { campaignFixture } from '../../test/fixtures';
import { useTradeStore } from '../items/trade/tradeStore';
import { useCloseCampaign, useCreateCampaign, useOpenCampaign } from './api';

vi.mock('../../bindings');

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
);

const startTrade = () =>
  useTradeStore.getState().addItem('offered', { id: 'i1', name: 'Rope', value: 12 });

describe('trade reset on campaign change', () => {
  beforeEach(() => {
    vi.mocked(commands.closeCampaign).mockResolvedValue(null);
    vi.mocked(commands.openCampaign).mockResolvedValue(campaignFixture);
    vi.mocked(commands.createCampaign).mockResolvedValue(campaignFixture);
  });

  it('is empty after closing and reopening the same campaign', async () => {
    const { result } = renderHook(() => ({ close: useCloseCampaign(), open: useOpenCampaign() }), {
      wrapper,
    });
    startTrade();

    await act(() => result.current.close.mutateAsync(undefined));
    expect(useTradeStore.getState().offered).toEqual([]);

    startTrade();
    await act(() => result.current.open.mutateAsync('/campaigns/drowned'));
    expect(useTradeStore.getState().offered).toEqual([]);
  });

  it('is empty after creating another campaign', async () => {
    const { result } = renderHook(() => useCreateCampaign(), { wrapper });
    startTrade();

    result.current.mutate({ parentDir: '/c', name: 'New', systemId: 'generic' });

    await waitFor(() => expect(useTradeStore.getState().offered).toEqual([]));
  });
});
