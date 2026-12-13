import { useLingui } from '@lingui/react/macro';
import { Plus } from 'lucide-react';
import { Fragment } from 'react';
import { EntityImage } from '../../components/section/EntityImage';
import { useSectionApi } from '../../components/section/SectionApi';
import { SheetTitle } from '../../components/section/SheetParts';
import { ghostButton } from '../../components/styles';
import { RichText } from '../../editor/RichText';
import type { Entity } from '../entities/types';
import { useOpenEntity } from '../entities/useOpenEntity';
import { usePlaceTree } from './api';

interface PlaceSheetProps {
  place: Entity;
  color: string;
  /** Called with the parent just before the create form opens. */
  onNewInside: (parentId: string) => void;
}

const hover = 'rounded-sm hover:bg-active-bg hover:text-gold-light';

export function PlaceSheet({ place, color, onNewInside }: PlaceSheetProps) {
  const { t } = useLingui();
  const tree = usePlaceTree(place.id).data;
  const open = useOpenEntity();
  const api = useSectionApi();
  return (
    <div className="grid gap-6 md:grid-cols-[16rem_minmax(0,1fr)]">
      <EntityImage
        assetId={place.imageAssetId}
        color={color}
        className="aspect-[3/4] w-full border border-gold/30 shadow-[0_0_24px_color-mix(in_srgb,var(--gold)_20%,transparent)]"
      />
      <div className="flex min-w-0 flex-col gap-4">
        {tree && tree.ancestors.length > 0 && (
          <nav
            aria-label={t`Place path`}
            className="flex flex-wrap items-center text-text-secondary"
          >
            {tree.ancestors.map((ancestor) => (
              <Fragment key={ancestor.id}>
                <button type="button" className={`${hover} px-1`} onClick={() => open(ancestor)}>
                  {ancestor.name}
                </button>
                <span aria-hidden="true">›</span>
              </Fragment>
            ))}
            <span className="px-1 text-text">{place.name}</span>
          </nav>
        )}
        <RichText doc={place.body} />
        <section aria-label={t`Contains`} className="grid gap-2">
          <SheetTitle>{t`Contains`}</SheetTitle>
          {tree?.children.length === 0 && (
            <p className="italic text-text-secondary">{t`Nothing inside yet.`}</p>
          )}
          <ul className="grid gap-0.5">
            {tree?.children.map((child) => (
              <li key={child.id}>
                <button
                  type="button"
                  className={`${hover} px-2 py-1 text-left`}
                  onClick={() => open(child)}
                >
                  {child.name}
                </button>
              </li>
            ))}
          </ul>
          <button
            type="button"
            className={`${ghostButton} self-start`}
            onClick={() => {
              onNewInside(place.id);
              api.create();
            }}
          >
            <Plus aria-hidden="true" size={16} />
            {t`New place inside`}
          </button>
        </section>
      </div>
    </div>
  );
}
