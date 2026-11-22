import { useLingui } from '@lingui/react/macro';
import type { CSSProperties } from 'react';
import { linkColorVar } from '../features/entities/linkColor';
import { useMentionTarget } from './mentionTargets';
import { MentionThumb } from './MentionThumb';
import { QuickView } from './QuickView';

const chip =
  'inline-flex items-baseline gap-1.5 border-b border-dotted border-[var(--lc)] text-[var(--lc)]';

/** An entity reference in text. Names come from the live data, so renames show at once. */
export function MentionChip({ id, interactive }: { id: string; interactive: boolean }) {
  const { t } = useLingui();
  const target = useMentionTarget(id);
  if (!target || target.trashed)
    return (
      <span className="text-text-muted line-through">
        {target?.entity.name ?? t`Unknown entity`}
      </span>
    );

  const { entity } = target;
  const style = { '--lc': linkColorVar(entity.type) } as CSSProperties;
  const content = (
    <>
      <MentionThumb assetId={entity.imageAssetId} />
      {entity.name}
    </>
  );
  if (!interactive)
    return (
      <span style={style} className={chip}>
        {content}
      </span>
    );
  return (
    <QuickView entity={entity} style={style}>
      <button type="button" className={`${chip} cursor-pointer hover:brightness-125`}>
        {content}
      </button>
    </QuickView>
  );
}
