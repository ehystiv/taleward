import { queryOptions, useQuery, useQueryClient } from '@tanstack/react-query';
import { listen } from '@tauri-apps/api/event';
import { useEffect, useRef } from 'react';
import { commands, type FogOp, type PlayerChange_Serialize as PlayerChange } from '../../bindings';
import { useCoreMutation } from '../entities/api';
import type { Box } from '../maps/canvas/types';
import { applyPlayerChange } from './applyChange';

export const playerViewQuery = queryOptions({
  queryKey: ['player', 'view'],
  queryFn: () => commands.playerView(),
});

export const playerStatusQuery = queryOptions({
  queryKey: ['player', 'status'],
  queryFn: () => commands.playerStatus(),
});

export const usePlayerStatus = () => useQuery(playerStatusQuery);

/**
 * Keeps the Player Window's view in step with `player://changed`. Fog strokes go to `onFog`
 * because they are painted onto the mask, not kept in the view.
 */
export function usePlayerChanges(onFog: (op: FogOp) => void) {
  const queryClient = useQueryClient();
  const fog = useRef(onFog);
  useEffect(() => {
    fog.current = onFog;
  });
  useEffect(() => {
    const refetch = () => queryClient.invalidateQueries({ queryKey: playerViewQuery.queryKey });
    const unlisten = listen<PlayerChange>('player://changed', ({ payload }) => {
      if (payload.kind === 'MapShown' || payload.kind === 'Reloaded') void refetch();
      else if (payload.kind === 'FogChanged') {
        if (payload.data.op.kind === 'Reset') void refetch();
        else fog.current(payload.data.op);
      } else {
        // Nothing cached to patch: refetch instead of dropping the delta.
        if (queryClient.getQueryData(playerViewQuery.queryKey))
          queryClient.setQueryData(
            playerViewQuery.queryKey,
            (view) => view && applyPlayerChange(view, payload),
          );
        else void refetch();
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

const status = [playerStatusQuery.queryKey];

export const useOpenPlayerWindow = () => useCoreMutation(() => commands.playerWindowOpen(), status);
export const useClosePlayerWindow = () =>
  useCoreMutation(() => commands.playerWindowClose(), status);
export const useShowMapToPlayers = () =>
  useCoreMutation((mapId: string) => commands.playerShowMap(mapId), status);
export const useSendViewToPlayers = () =>
  useCoreMutation((rect: Box) => commands.playerSendView(rect), status);
export const useFitForPlayers = () => useCoreMutation(() => commands.playerFit(), status);
export const useShowImageToPlayers = () =>
  useCoreMutation(
    ({ assetId, title }: { assetId: string; title: string }) =>
      commands.playerShowImage(assetId, title),
    status,
  );
export const useHideImageFromPlayers = () =>
  useCoreMutation(() => commands.playerHideImage(), status);
export const useBlankPlayers = () =>
  useCoreMutation((blank: boolean) => commands.playerBlank(blank), status);
