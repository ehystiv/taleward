import { useLingui } from '@lingui/react/macro';
import { Globe, LogIn, Pencil, Undo2 } from 'lucide-react';
import { EntityImage } from '../../components/section/EntityImage';
import { ghostButton, goldButton } from '../../components/styles';
import type { MapActions } from './MapCard';
import type { MapSummary } from './types';

interface WorldMapBannerProps {
  world: MapSummary | undefined;
  /** The Place of the world map when it is in the Trash. */
  trashedPlaceId: string | null;
  actions: Pick<MapActions, 'open' | 'edit'>;
  onCreate: () => void;
  onRestore: (placeId: string) => void;
}

const frame = 'flex flex-col items-center gap-3 rounded-md border border-dashed p-6 text-center';

/** The world map on top of the home, or what to do when there is none. */
export function WorldMapBanner({
  world,
  trashedPlaceId,
  actions,
  onCreate,
  onRestore,
}: WorldMapBannerProps) {
  const { t } = useLingui();
  if (world) {
    return (
      <section
        aria-label={t`World map`}
        className="relative overflow-hidden rounded-md border border-gold/40"
      >
        <EntityImage
          assetId={world.imageAssetId}
          color="var(--gold)"
          className="h-48 rounded-none"
        />
        <div className="absolute inset-x-0 bottom-0 flex items-end gap-3 bg-gradient-to-t from-surface-deep/90 to-transparent p-4">
          <div className="min-w-0 flex-1">
            <div className="font-display text-xs tracking-[0.08em] text-gold [font-variant:small-caps]">
              {t`World map`}
            </div>
            <h3 className="truncate text-xl">{world.name}</h3>
          </div>
          <button
            type="button"
            className={ghostButton}
            aria-label={t`Edit ${world.name}`}
            onClick={() => actions.edit(world)}
          >
            <Pencil aria-hidden="true" size={16} />
            {t`Edit`}
          </button>
          <button
            type="button"
            className={goldButton}
            aria-label={t`Open ${world.name}`}
            onClick={() => actions.open(world)}
          >
            <LogIn aria-hidden="true" size={16} />
            {t`Open`}
          </button>
        </div>
      </section>
    );
  }
  return (
    <section aria-label={t`World map`} className={`${frame} border-border-subtle`}>
      <Globe aria-hidden="true" size={28} className="text-gold" />
      {trashedPlaceId ? (
        <>
          <p>{t`The world map is in the Trash. Restore it to bring it back.`}</p>
          <button type="button" className={goldButton} onClick={() => onRestore(trashedPlaceId)}>
            <Undo2 aria-hidden="true" size={16} />
            {t`Restore`}
          </button>
        </>
      ) : (
        <>
          <p>{t`No world map yet. Add the big picture of your setting.`}</p>
          <button type="button" className={goldButton} onClick={onCreate}>
            {t`Create world map`}
          </button>
        </>
      )}
    </section>
  );
}
