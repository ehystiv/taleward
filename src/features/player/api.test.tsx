import { listen } from '@tauri-apps/api/event';
import { waitFor } from '@testing-library/react';
import type { PlayerChange } from '../../bindings';
import { renderWithQuery } from '../../test/renderWithQuery';
import { playerViewQuery, usePlayerChanges } from './api';

vi.mock('@tauri-apps/api/event');

function Listener() {
  usePlayerChanges(() => {});
  return null;
}

describe('usePlayerChanges', () => {
  it('refetches the view instead of dropping a delta when nothing is cached', async () => {
    let emit: (change: PlayerChange) => void = () => {};
    vi.mocked(listen).mockImplementation((_event, handler) => {
      emit = (payload) => (handler as (e: { payload: PlayerChange }) => void)({ payload });
      return Promise.resolve(vi.fn());
    });
    const { queryClient } = renderWithQuery(<Listener />);
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
    await waitFor(() => expect(listen).toHaveBeenCalled());

    emit({ kind: 'TokenRemoved', data: 't1' });

    expect(invalidate).toHaveBeenCalledWith({ queryKey: playerViewQuery.queryKey });
  });
});
