import { useMutation, useQueryClient } from '@tanstack/react-query';
import { commands, type MapChange } from '../../../bindings';
import { toast } from '../../../components/toast-store';
import { useErrorMessage } from '../../campaign/errors';
import type { CameraState, MapDetail, MapTarget, WorldPoint } from './types';

const upsert = <T extends { id: string }>(list: T[], item: T) =>
  list.some((x) => x.id === item.id)
    ? list.map((x) => (x.id === item.id ? item : x))
    : [...list, item];

/** Applies one `map://changed` delta; map-level changes (reload, removal) are handled by refetching and fog by the fog layer. */
export function applyMapChange(detail: MapDetail, change: MapChange): MapDetail {
  const forThisMap = (mapId: string) => mapId === detail.map.id;
  switch (change.kind) {
    case 'MapUpdated':
      return forThisMap(change.data.id)
        ? { ...detail, map: change.data as MapDetail['map'] }
        : detail;
    case 'TokenUpserted':
      return forThisMap(change.data.mapId)
        ? { ...detail, tokens: upsert(detail.tokens, change.data as MapDetail['tokens'][number]) }
        : detail;
    case 'EncounterUpdated':
      return forThisMap(change.data.mapId)
        ? {
            ...detail,
            tokens: (change.data.tokens as MapDetail['tokens']).reduce(upsert, detail.tokens),
          }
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
    case 'FogChanged':
    case 'Reloaded':
      return detail;
  }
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
