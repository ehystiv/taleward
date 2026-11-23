import { listen } from '@tauri-apps/api/event';
import { waitFor } from '@testing-library/react';
import { renderWithQuery } from '../../test/renderWithQuery';
import { mapBuilder } from '../../test/mapBuilders';
import type { MapChange } from '../../bindings';
import { useMapChanges } from './api';
import { subscribeFog } from './canvas/fogBus';
import { mapDetailBuilder, tokenBuilder } from './canvas/mapBuilders';
import type { MapDetail } from './canvas/types';

vi.mock('@tauri-apps/api/event');

function Listener() {
  useMapChanges();
  return null;
}

async function mountAndEmit(change: MapChange) {
  let emit: (change: MapChange) => void = () => {};
  const unlisten = vi.fn();
  vi.mocked(listen).mockImplementation((_event, handler) => {
    emit = (payload) => (handler as (e: { payload: MapChange }) => void)({ payload });
    return Promise.resolve(unlisten);
  });
  const { queryClient, unmount } = renderWithQuery(<Listener />);
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
  await waitFor(() => expect(listen).toHaveBeenCalledWith('map://changed', expect.any(Function)));
  emit(change);
  return {
    queryClient,
    invalidated: () => invalidate.mock.calls.map(([f]) => f?.queryKey),
    unmount,
    unlisten,
  };
}

describe('useMapChanges', () => {
  it.each([
    {
      name: 'Reloaded',
      change: { kind: 'Reloaded' } as MapChange,
      keys: [['maps'], ['map'], ['encounter'], ['fog']],
    },
    {
      name: 'MapUpdated',
      change: { kind: 'MapUpdated', data: mapBuilder({ id: 'm1' }) } as MapChange,
      keys: [['maps'], ['map', 'm1']],
    },
    {
      name: 'MapRemoved',
      change: { kind: 'MapRemoved', data: { mapId: 'm2' } } as MapChange,
      keys: [['maps'], ['map', 'm2']],
    },
    {
      name: 'a token change',
      change: { kind: 'TokenRemoved', data: { mapId: 'm1', id: 't1' } } as MapChange,
      keys: [['encounter', 'm1']],
    },
    {
      name: 'a fog reset after undo',
      change: { kind: 'FogChanged', data: { mapId: 'm1', op: { kind: 'Reset' } } } as MapChange,
      keys: [['fog', 'm1']],
    },
    {
      name: 'a fog fill',
      change: {
        kind: 'FogChanged',
        data: { mapId: 'm1', op: { kind: 'Fill', data: 'cover' } },
      } as MapChange,
      keys: [],
    },
    {
      name: 'a pin change',
      change: { kind: 'PinRemoved', data: { mapId: 'm1', id: 'p1' } } as MapChange,
      keys: [],
    },
  ])('invalidates $keys on $name', async ({ change, keys }) => {
    const { invalidated } = await mountAndEmit(change);

    expect(invalidated()).toEqual(keys);
  });

  it('patches the cached map with a token delta', async () => {
    let emit: (change: MapChange) => void = () => {};
    vi.mocked(listen).mockImplementation((_event, handler) => {
      emit = (payload) => (handler as (e: { payload: MapChange }) => void)({ payload });
      return Promise.resolve(() => {});
    });
    const { queryClient } = renderWithQuery(<Listener />);
    queryClient.setQueryData(
      ['map', 'm1'],
      mapDetailBuilder({ tokens: [tokenBuilder({ id: 't1' })] }),
    );
    await waitFor(() => expect(listen).toHaveBeenCalled());

    emit({ kind: 'TokenRemoved', data: { mapId: 'm1', id: 't1' } });

    expect(queryClient.getQueryData<MapDetail>(['map', 'm1'])?.tokens).toEqual([]);
  });

  it('forwards a fog op to the canvas of that map', async () => {
    const listener = vi.fn();
    const stop = subscribeFog('m1', listener);
    const op = { kind: 'Fill', data: 'reveal' } as const;

    await mountAndEmit({ kind: 'FogChanged', data: { mapId: 'm1', op } });

    expect(listener).toHaveBeenCalledWith(op);
    stop();
  });

  it('stops listening when unmounted', async () => {
    const { unmount, unlisten } = await mountAndEmit({ kind: 'Reloaded' });

    unmount();

    await waitFor(() => expect(unlisten).toHaveBeenCalled());
  });
});
