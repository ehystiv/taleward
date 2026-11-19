import { Link } from '@tanstack/react-router';
import type { CSSProperties } from 'react';
import { sectionOfType } from '../../app/sections';
import type { EntitySummary } from '../../features/entities/types';
import { EntityImage } from './EntityImage';

const chip =
  'inline-flex items-baseline gap-1.5 border-b border-dotted border-[var(--lc)] text-[var(--lc)]';

/**
 * An entity reference in running text (§9.2): category color, dotted underline, thumbnail dot.
 * Inside forms pass `static` so a click can't navigate away from unsaved edits.
 */
export function EntityLinkChip({
  entity,
  static: isStatic = false,
}: {
  entity: EntitySummary;
  static?: boolean;
}) {
  const section = sectionOfType(entity.type);
  if (!section) return <span>{entity.name}</span>;
  const content = (
    <>
      <EntityImage
        assetId={entity.imageAssetId}
        color={section.color}
        className="inline-block size-3 shrink-0 self-center !rounded-full"
      />
      {entity.name}
    </>
  );
  const style = { '--lc': section.color } as CSSProperties;
  if (isStatic)
    return (
      <span style={style} className={chip}>
        {content}
      </span>
    );
  return (
    <Link to={section.to} style={style} className={`${chip} hover:brightness-125`}>
      {content}
    </Link>
  );
}
