import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { listen } from '@tauri-apps/api/event';
import type { ReactNode } from 'react';
import type { MapChange } from '../../../bindings';
import { applyMapChange, useMapDetail } from './mapDetail';
import { mapDetailBuilder, pinBuilder, areaBuilder, tokenBuilder } from './mapBuilders';
import type { MapDetail } from './types';
import { commands } from '../../../bindings';

vi.mock('../../../bindings');
vi.mock('@tauri-apps/api/event', () => ({ listen: vi.fn() }));

const detail = mapDetailBuilder({
  tokens: [tokenBuilder({ id: 't1' })],
  pins: [pinBuilder({ id: 'p1' })],
  areas: [areaBuilder({ id: 'a1' })],
});

describe('applyMapChange', () => {
  it.each<[string, MapChange, (d: MapDetail) => unknown, unknown]>([
    ['updates a token', { kind: 'TokenUpserted', data: tokenBuilder({ id: 't1', x: 5 }) }, (d) => d.tokens.map((t) => t.x), [5]],
    ['adds a token', { kind: 'TokenUpserted', data: tokenBuilder({ id: 't2' }) }, (d) => d.tokens.map((t) => t.id), ['t1', 't2']],
    ['removes a token', { kind: 'TokenRemoved', data: { mapId: 'm1', id: 't1' } }, (d) => d.tokens, []],
    ['adds a pin', { kind: 'PinUpserted', data: pinBuilder({ id: 'p2' }) }, (d) => d.pins.length, 2],
    ['removes a pin', { kind: 'PinRemoved', data: { mapId: 'm1', id: 'p1' } }, (d) => d.pins, []],
    ['updates an area', { kind: 'AreaUpserted', data: areaBuilder({ id: 'a1', body: 'Hall' }) }, (d) => d.areas[0]?.body, 'Hall'],
    ['removes an area', { kind: 'AreaRemoved', data: { mapId: 'm1', id: 'a1' } }, (d) => d.areas, []],
    ['replaces the map', { kind: 'MapUpdated', data: { ...detail.map, name: 'Renamed' } }, (d) => d.map.name, 'Renamed'],
    ['ignores another map', { kind: 'TokenUpserted', data: tokenBuilder({ id: 't9', mapId: 'other' }) }, (d) => d.tokens.length, 1],
    ['ignores the removal of the map', { kind: 'MapRemoved', data: { mapId: 'm1' } }, (d) => d.tokens.length, 1],
  ])('%s', (_name, change, pick, expected) => {
    const next = applyMapChange(detail, change);

    expect(next && pick(next)).toEqual(expected);
  });

  it('asks for a refetch after undo or redo', () => {
    expect(applyMapChange(detail, { kind: 'Reloaded' })).toBeNull();
  });
});

describe('useMapDetail', () => {
  const setup = () => {
    let emit: (change: MapChange) => void = () => {};
    vi.mocked(listen).mockImplementation((_event, handler) => {
      emit = (payload) => (handler as (e: { payload: MapChange }) => void)({ payload });
      return Promise.resolve(() => {});
    });
    vi.mocked(commands.getMap).mockResolvedValue(detail);
    const client = new QueryClient();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    return { ...renderHook(() => useMapDetail('m1'), { wrapper }), emit: (c: MapChange) => emit(c) };
  };

  it('patches the cached map with a delta', async () => {
    const { result, emit } = setup();
    await waitFor(() => expect(result.current.data).toBeDefined());

    emit({ kind: 'TokenRemoved', data: { mapId: 'm1', id: 't1' } });

    await waitFor(() => expect(result.current.data?.tokens).toEqual([]));
    expect(commands.getMap).toHaveBeenCalledTimes(1);
  });

  it('refetches on a reload', async () => {
    const { result, emit } = setup();
    await waitFor(() => expect(result.current.data).toBeDefined());

    emit({ kind: 'Reloaded' });

    await waitFor(() => expect(commands.getMap).toHaveBeenCalledTimes(2));
  });
});
