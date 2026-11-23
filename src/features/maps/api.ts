import { queryOptions, useQuery, useQueryClient } from '@tanstack/react-query';
import { listen } from '@tauri-apps/api/event';
import { useEffect } from 'react';
import { commands, type MapChange, type MapInput, type MapUpdate } from '../../bindings';
import { useCoreMutation } from '../entities/api';
import { applyMapChange } from './canvas/mapDetail';
import type { MapDetail } from './canvas/types';

export const mapsQuery = queryOptions({
  queryKey: ['maps', 'list'],
  queryFn: () => commands.listMaps(),
});

export const mapQuery = (id: string) =>
  queryOptions({ queryKey: ['map', id], queryFn: () => commands.getMap(id) });

/** The Place of the world map when it is in the Trash, else null. */
export const worldMapInTrashQuery = queryOptions({
  queryKey: ['maps', 'world-in-trash'],
  queryFn: () => commands.worldMapInTrash(),
});

export const useMaps = () => useQuery(mapsQuery);
export const useMap = (id: string) => useQuery(mapQuery(id));
export const useWorldMapInTrash = () => useQuery(worldMapInTrashQuery);

// A map's Place is an entity, so entity views and the Trash change with it.
const mapKeys = [['maps'], ['map'], ['entities'], ['entity'], ['trash'], ['backlinks'], ['search']];

export const useCreateMap = () =>
  useCoreMutation((input: MapInput) => commands.createMap(input), mapKeys);

export const useUpdateMap = () =>
  useCoreMutation(
    ({ id, input }: { id: string; input: MapUpdate }) => commands.updateMap(id, input),
    mapKeys,
  );

export const useMoveMap = () =>
  useCoreMutation(
    ({ id, folderId }: { id: string; folderId: string | null }) =>
      commands.moveMap(id, folderId, null),
    mapKeys,
  );

/** Trashes the map's Place, which hides the map. */
export const useTrashMap = () => useCoreMutation((id: string) => commands.trashMap(id), mapKeys);

/** Restores the Place of a trashed world map, which brings the map back. */
export const useRestoreWorldMap = () =>
  useCoreMutation((placeId: string) => commands.restoreEntity(placeId), mapKeys);

/** Keeps the map queries in step with the core's `map://changed` events. */
export function useMapChanges() {
  const queryClient = useQueryClient();
  useEffect(() => {
    const invalidate = (queryKey: string[]) => queryClient.invalidateQueries({ queryKey });
    const unlisten = listen<MapChange>('map://changed', ({ payload }) => {
      if (payload.kind === 'Reloaded') {
        void invalidate(['maps']);
        void invalidate(['map']);
      } else if (payload.kind === 'MapUpdated' || payload.kind === 'MapRemoved') {
        const id = payload.kind === 'MapUpdated' ? payload.data.id : payload.data.mapId;
        void invalidate(['maps']);
        void invalidate(['map', id]);
      } else {
        // Token, pin and area deltas patch the open map in place, so the canvas diffs sprites.
        const key = ['map', payload.data.mapId];
        queryClient.setQueryData<MapDetail>(
          key,
          (detail) => detail && applyMapChange(detail, payload),
        );
      }
    });
    return () => {
      void unlisten.then((stop) => stop());
    };
  }, [queryClient]);
}
