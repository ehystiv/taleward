import { useEffect, useImperativeHandle, useRef, type Ref } from 'react';
import type { FogOp, PlayerView_Serialize } from '../../../bindings';
import { createPlayerScene, type PlayerSceneApi, type PlayerSceneFactory } from './playerScene';

export type PlayerCanvasHandle = { applyFog(op: FogOp): void };

type Props = {
  view: PlayerView_Serialize;
  ref?: Ref<PlayerCanvasHandle>;
  /** Replaces the PixiJS scene in tests. */
  createScene?: PlayerSceneFactory;
};

/** The shown map for the players; React owns the host element, the scene updates in place. */
export function PlayerCanvas({ view, ref, createScene = createPlayerScene }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<PlayerSceneApi | null>(null);
  // Fog operations that arrive while PixiJS is still starting.
  const early = useRef<FogOp[]>([]);
  const latest = useRef(view);
  useEffect(() => {
    latest.current = view;
  });

  const map = view.map;
  const mapId = map?.id;
  useEffect(() => {
    const host = hostRef.current;
    const shown = latest.current.map;
    if (!host || !shown) return;
    let cancelled = false;
    let scene: PlayerSceneApi | null = null;
    createScene(host, shown)
      .then((created) => {
        if (cancelled) return created.destroy();
        scene = sceneRef.current = created;
        const current = latest.current;
        created.setItems(current.tokens, current.pins);
        created.setActiveToken(current.activeTokenId);
        created.showRect(current.view);
        if (current.fog) created.setFog(current.fog);
        for (const op of early.current.splice(0)) created.applyFog(op);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      early.current = [];
      sceneRef.current = null;
      scene?.destroy();
    };
  }, [mapId, createScene]);

  useEffect(() => sceneRef.current?.setItems(view.tokens, view.pins), [view.tokens, view.pins]);
  useEffect(() => sceneRef.current?.setActiveToken(view.activeTokenId), [view.activeTokenId]);
  useEffect(() => sceneRef.current?.showRect(view.view), [view.view]);
  useEffect(() => {
    if (view.fog) sceneRef.current?.setFog(view.fog);
  }, [view.fog]);

  useImperativeHandle(
    ref,
    () => ({
      applyFog: (op) => (sceneRef.current ? sceneRef.current.applyFog(op) : early.current.push(op)),
    }),
    [],
  );

  return <div ref={hostRef} className="size-full overflow-hidden" />;
}
