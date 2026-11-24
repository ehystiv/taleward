import { useLingui } from '@lingui/react/macro';
import { EntityImage } from '../../components/section/EntityImage';
import { SheetTitle } from '../../components/section/SheetParts';
import { RichText } from '../../editor/RichText';
import type { Entity } from '../entities/types';
import { useOpenEntity } from '../entities/useOpenEntity';
import { useNotePlaces } from './api';

export function NoteSheet({ note, color }: { note: Entity; color: string }) {
  const { t } = useLingui();
  const places = useNotePlaces(note.id).data ?? [];
  const open = useOpenEntity();
  return (
    <div className="grid gap-6 md:grid-cols-[16rem_minmax(0,1fr)]">
      <EntityImage
        assetId={note.imageAssetId}
        color={color}
        className="aspect-[3/4] w-full border border-gold/30 shadow-[0_0_24px_color-mix(in_srgb,var(--gold)_20%,transparent)]"
      />
      <div className="flex min-w-0 flex-col gap-4">
        <RichText doc={note.body} />
        {places.length > 0 && (
          <section aria-label={t`Linked to`} className="grid gap-2">
            <SheetTitle>{t`Linked to`}</SheetTitle>
            <ul className="flex flex-wrap gap-2">
              {places.map((place) => (
                <li key={place.id}>
                  <button
                    type="button"
                    className="rounded-full border border-border-subtle px-3 py-0.5 text-sm hover:border-gold hover:text-gold-light"
                    onClick={() => open(place)}
                  >
                    {place.name}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}
