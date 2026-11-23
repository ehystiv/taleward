import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { I18nProvider } from '@lingui/react';
import { i18n } from '../../app/i18n';
import { useLocaleStore } from '../../app/locale-store';
import { commands } from '../../bindings';
import { useCreateEvent, useDeleteEvent, useEvents, useUpdateEvent } from './api';

vi.mock('../../bindings');

const input = {
  gameDate: { year: 1, month: 1, day: 1, hour: 0, minute: 0 },
  title: 'Fall of the keep',
  body: null,
  kind: 'history' as const,
};

function setup() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
  const wrapper = ({ children }: { children: ReactNode }) => (
    <I18nProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </I18nProvider>
  );
  return { wrapper, invalidate };
}

describe('journal api', () => {
  beforeEach(() => useLocaleStore.getState().setLocale('en'));

  it('lists events', async () => {
    vi.mocked(commands.listEvents).mockResolvedValue([]);
    const { result } = renderHook(() => useEvents(), { wrapper: setup().wrapper });

    await waitFor(() => expect(result.current.data).toEqual([]));
  });

  it.each([
    [
      'create',
      () => useCreateEvent(),
      (m: ReturnType<typeof useCreateEvent>) => m.mutateAsync(input),
    ],
    [
      'update',
      () => useUpdateEvent(),
      (m: ReturnType<typeof useUpdateEvent>) => m.mutateAsync({ id: 'e1', input }),
    ],
    [
      'delete',
      () => useDeleteEvent(),
      (m: ReturnType<typeof useDeleteEvent>) => m.mutateAsync('e1'),
    ],
  ] as const)('%s refreshes events and the timeline', async (_name, hook, run) => {
    vi.mocked(commands.createEvent).mockResolvedValue({ id: 'e1', ...input });
    vi.mocked(commands.updateEvent).mockResolvedValue({ id: 'e1', ...input });
    vi.mocked(commands.deleteEvent).mockResolvedValue(null);
    const { wrapper, invalidate } = setup();
    const { result } = renderHook(() => hook(), { wrapper });

    // The union of hook types cannot be narrowed per row, so cast at the call site.
    await act(() => run(result.current as never));

    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['events'] });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['journal-timeline'] });
  });
});
