import { queryOptions, useQuery, useQueryClient } from '@tanstack/react-query';
import { listen } from '@tauri-apps/api/event';
import { useEffect, useRef } from 'react';
import {
  commands,
  type AreaInput_Deserialize,
  type FogMode,
  type FogOp,
  type FogRect,
  type Grid,
  type MapChange,
  type MapInput,
  type MapUpdate,
  type PinInput_Deserialize,
  type TokenInput_Deserialize,
} from '../../bindings';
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

export const mapPanelQuery = (id: string) =>
  queryOptions({ queryKey: ['map', id, 'panel'], queryFn: () => commands.mapPanel(id) });

/** The whole fog mask; dropped with the map and refetched after undo and redo. */
export const fogMaskQuery = (mapId: string) =>
  queryOptions({
    queryKey: ['fog', mapId],
    queryFn: () => commands.fogMask(mapId),
    staleTime: Infinity,
    gcTime: 0,
  });

/** The map of a place, or null; under `map` so map changes refresh it. */
export const mapOfPlaceQuery = (placeId: string) =>
  queryOptions({
    queryKey: ['map', 'of-place', placeId],
    queryFn: () => commands.mapOfPlace(placeId),
  });

export const useMaps = () => useQuery(mapsQuery);
export const useMap = (id: string) => useQuery(mapQuery(id));
export const useWorldMapInTrash = () => useQuery(worldMapInTrashQuery);
export const useMapPanel = (id: string) => useQuery(mapPanelQuery(id));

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

// Token, pin, area and grid edits are confirmed by `map://changed` events, so nothing is refetched.
export const useSetMapGrid = (mapId: string) =>
  useCoreMutation((grid: Grid) => commands.setMapGrid(mapId, grid), []);

export const useAddToken = (mapId: string) =>
  useCoreMutation((input: TokenInput_Deserialize) => commands.addToken(mapId, input), []);
export const useUpdateToken = () =>
  useCoreMutation(
    ({ id, input }: { id: string; input: TokenInput_Deserialize }) =>
      commands.updateToken(id, input),
    [],
  );
export const useRemoveToken = () => useCoreMutation((id: string) => commands.removeToken(id), []);

export const useAddPin = (mapId: string) =>
  useCoreMutation((input: PinInput_Deserialize) => commands.addPin(mapId, input), []);
export const useUpdatePin = () =>
  useCoreMutation(
    ({ id, input }: { id: string; input: PinInput_Deserialize }) => commands.updatePin(id, input),
    [],
  );
export const useRemovePin = () => useCoreMutation((id: string) => commands.removePin(id), []);

export const useAddArea = (mapId: string) =>
  useCoreMutation((input: AreaInput_Deserialize) => commands.addArea(mapId, input), []);
export const useUpdateArea = () =>
  useCoreMutation(
    ({ id, input }: { id: string; input: AreaInput_Deserialize }) => commands.updateArea(id, input),
    [],
  );
export const useRemoveArea = () => useCoreMutation((id: string) => commands.removeArea(id), []);

export const useFogRect = (mapId: string) =>
  useCoreMutation((rect: FogRect) => commands.fogRect(mapId, rect), []);

export const useFogFill = (mapId: string) =>
  useCoreMutation(
    (mode: FogMode) =>
      mode === 'cover' ? commands.fogCoverAll(mapId) : commands.fogRevealAll(mapId),
    [],
  );

/** The core side of a brush stroke; the scene paints it locally while these calls catch up. */
export const fogStrokeSink = (mapId: string) => ({
  begin: (mode: FogMode) => commands.fogStrokeBegin(mapId, mode),
  add: commands.fogStrokeAdd,
  end: commands.fogStrokeEnd,
});

/** Calls `onOp` with each fog op the core applies to this map, so the canvas paints it in place. */
export function useFogChanges(mapId: string, onOp: (op: FogOp) => void) {
  const latest = useRef(onOp);
  useEffect(() => {
    latest.current = onOp;
  });
  useEffect(() => {
    const unlisten = listen<MapChange>('map://changed', ({ payload }) => {
      if (payload.kind === 'FogChanged' && payload.data.mapId === mapId) {
        latest.current(payload.data.op);
      }
    });
    return () => {
      void unlisten.then(
        (stop) => stop(),
        () => {},
      );
    };
  }, [mapId]);
}

/** Keeps the map queries in step with the core's `map://changed` events. */
export function useMapChanges() {
  const queryClient = useQueryClient();
  useEffect(() => {
    const invalidate = (queryKey: string[]) => queryClient.invalidateQueries({ queryKey });
    const unlisten = listen<MapChange>('map://changed', ({ payload }) => {
      if (payload.kind === 'Reloaded') {
        void invalidate(['maps']);
        void invalidate(['map']);
        void invalidate(['encounter']);
        void invalidate(['fog']);
      } else if (payload.kind === 'FogChanged') {
        // The open canvas paints fog ops itself (useFogChanges); Reset needs a fresh mask.
        if (payload.data.op.kind === 'Reset') void invalidate(['fog', payload.data.mapId]);
      } else if (payload.kind === 'MapUpdated' || payload.kind === 'MapRemoved') {
        const id = payload.kind === 'MapUpdated' ? payload.data.id : payload.data.mapId;
        void invalidate(['maps']);
        void invalidate(['map', id]);
      } else {
        // Token, pin and area deltas patch the open map in place, so the canvas diffs sprites.
        const key = ['map', payload.data.mapId];
        // The roster shows token labels and alignment, so token edits refresh it too.
        if (payload.kind.startsWith('Token') || payload.kind === 'EncounterUpdated')
          void invalidate(['encounter', payload.data.mapId]);
        // Nothing cached to patch: refetch instead of dropping the delta.
        if (queryClient.getQueryData<MapDetail>(key))
          queryClient.setQueryData<MapDetail>(
            key,
            (detail) => detail && applyMapChange(detail, payload),
          );
        else void invalidate(key);
      }
    });
    return () => {
      void unlisten.then(
        (stop) => stop(),
        () => {},
      );
    };
  }, [queryClient]);
}
