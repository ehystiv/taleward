import { useLingui } from '@lingui/react/macro';
import { useQuery } from '@tanstack/react-query';
import { convertFileSrc } from '@tauri-apps/api/core';
import { useRef } from 'react';
import { playerViewQuery, usePlayerChanges } from './api';
import { PlayerCanvas, type PlayerCanvasHandle } from './canvas/PlayerCanvas';
import type { PlayerSceneFactory } from './canvas/playerScene';

/**
 * The table screen. It only reads `player_view` and listens to `player://changed`; the GM drives
 * everything. Blank wins over the image, which covers the map.
 */
export function PlayerScreen({ createScene }: { createScene?: PlayerSceneFactory }) {
  const { t } = useLingui();
  const canvas = useRef<PlayerCanvasHandle>(null);
  usePlayerChanges((op) => canvas.current?.applyFog(op));
  const view = useQuery(playerViewQuery).data;
  if (!view) return <div className="fixed inset-0 bg-black" />;

  return (
    <div className="fixed inset-0 cursor-none overflow-hidden bg-black">
      {view.map ? (
        <PlayerCanvas ref={canvas} view={view} createScene={createScene} />
      ) : (
        !view.image && (
          <p className="absolute inset-0 grid place-items-center px-8 text-center font-display text-lg tracking-[0.12em] text-text-muted">
            {t`Waiting for the game master`}
          </p>
        )
      )}
      {view.image && (
        <figure className="absolute inset-0 bg-black">
          <img
            src={convertFileSrc(view.image.path)}
            alt={view.image.title}
            className="size-full object-contain"
          />
          <figcaption className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent px-8 pb-6 pt-16 text-center font-display text-3xl tracking-[0.08em] text-gold-light">
            {view.image.title}
          </figcaption>
        </figure>
      )}
      {view.blank && <div data-testid="blank" className="absolute inset-0 bg-black" />}
    </div>
  );
}
