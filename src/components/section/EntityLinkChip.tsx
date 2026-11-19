import { Link } from '@tanstack/react-router';
import type { CSSProperties } from 'react';
import { sectionOfType } from '../../app/sections';
import type { EntitySummary } from '../../features/entities/types';
import { EntityImage } from './EntityImage';

/** A link to an entity in running text (§9.2): category color, dotted underline, thumbnail dot. */
export function EntityLinkChip({ entity }: { entity: EntitySummary }) {
  const section = sectionOfType(entity.type);
  if (!section) return <span>{entity.name}</span>;
  return (
    <Link
      to={section.to}
      style={{ '--lc': section.color } as CSSProperties}
      className="inline-flex items-baseline gap-1.5 border-b border-dotted border-[var(--lc)] text-[var(--lc)] hover:brightness-125"
    >
      <EntityImage
        assetId={entity.imageAssetId}
        color={section.color}
        className="inline-block size-3 shrink-0 self-center !rounded-full"
      />
      {entity.name}
    </Link>
  );
}
