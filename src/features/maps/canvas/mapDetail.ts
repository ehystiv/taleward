import { useEffect } from 'react';
import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { listen } from '@tauri-apps/api/event';
import { commands, type MapChange } from '../../../bindings';
import { toast } from '../../../components/toast-store';
import { useErrorMessage } from '../../campaign/errors';
import type { CameraState, MapDetail, MapTarget, WorldPoint } from './types';

export const mapDetailQuery = (id: string) =>
  queryOptions({ queryKey: ['map', id], queryFn: () => commands.getMap(id) });

const upsert = <T extends { id: string }>(list: T[], item: T) =>
  list.some((x) => x.id === item.id) ? list.map((x) => (x.id === item.id ? item : x)) : [...list, item];

/** Applies one `map://changed` delta; null means the map must be refetched. */
export function applyMapChange(detail: MapDetail, change: MapChange): MapDetail | null {
  const forThisMap = (mapId: string) => mapId === detail.map.id;
  switch (change.kind) {
    case 'Reloaded':
      return null;
    case 'MapUpdated':
      return forThisMap(change.data.id) ? { ...detail, map: change.data as MapDetail['map'] } : detail;
    case 'TokenUpserted':
      return forThisMap(change.data.mapId)
        ? { ...detail, tokens: upsert(detail.tokens, change.data as MapDetail['tokens'][number]) }
        : detail;
    case 'PinUpserted':
      return forThisMap(change.data.mapId)
        ? { ...detail, pins: upsert(detail.pins, change.data as MapDetail['pins'][number]) }
        : detail;
    case 'AreaUpserted':
      return forThisMap(change.data.mapId)
        ? { ...detail, areas: upsert(detail.areas, change.data as MapDetail['areas'][number]) }
        : detail;
    case 'TokenRemoved':
      return { ...detail, tokens: detail.tokens.filter((t) => t.id !== change.data.id) };
    case 'PinRemoved':
      return { ...detail, pins: detail.pins.filter((p) => p.id !== change.data.id) };
    case 'AreaRemoved':
      return { ...detail, areas: detail.areas.filter((a) => a.id !== change.data.id) };
    case 'MapRemoved':
      return detail;
  }
}

/** The open map, kept current by the core's `map://changed` events. */
export function useMapDetail(id: string) {
  const queryClient = useQueryClient();
  useEffect(() => {
    const unlisten = listen<MapChange>('map://changed', ({ payload }) => {
      const key = ['map', id];
      const current = queryClient.getQueryData<MapDetail>(key);
      const next = current && applyMapChange(current, payload);
      if (next) queryClient.setQueryData(key, next);
      else void queryClient.invalidateQueries({ queryKey: key });
    });
    return () => void unlisten.then((off) => off());
  }, [id, queryClient]);
  return useQuery(mapDetailQuery(id));
}

/** Moves a token (already snapped) or a pin; the delta event then confirms the new position. */
export function useMoveObject(mapId: string) {
  const queryClient = useQueryClient();
  const message = useErrorMessage();
  return useMutation({
    mutationFn: async ({ target, point }: { target: MapTarget; point: WorldPoint }) => {
      if (target.kind === 'token') await commands.moveToken(target.id, point.x, point.y);
      else await commands.movePin(target.id, point.x, point.y);
    },
    onError: (error) => {
      toast.error(message(error));
      void queryClient.invalidateQueries({ queryKey: ['map', mapId] });
    },
  });
}

/** Saves the camera; failures are not worth a toast. */
export const saveViewport = (mapId: string, camera: CameraState) =>
  commands.setMapViewport(mapId, { x: camera.x, y: camera.y, zoom: camera.zoom }).catch(() => {});
