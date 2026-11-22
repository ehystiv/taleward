import { useLingui } from '@lingui/react/macro';
import type { CSSProperties } from 'react';
import { sectionOfType } from '../../app/sections';
import type { Backlink } from '../../bindings';
import { useBacklinks } from '../../features/entities/api';
import { useOpenEntity } from '../../features/entities/useOpenEntity';
import { ErrorAlert } from '../ErrorAlert';
import { SheetTitle } from './SheetParts';

// These types have no screen yet, so their names are plain text.
const WITHOUT_SCREEN: Backlink['type'][] = ['quest', 'faction', 'journal'];

function useKindLabel() {
  const { t } = useLingui();
  return (kind: string) => {
    switch (kind) {
      case 'mention':
        return t`mention`;
      case 'has_item':
        return t`gear`;
      case 'has_spell':
        return t`spell`;
      default:
        return t`link`;
    }
  };
}

/** Groups rows by source: one entity linking by several kinds is a single row. */
function bySource(backlinks: Backlink[]) {
  const sources = new Map<string, { source: Backlink; kinds: string[] }>();
  for (const link of backlinks) {
    const entry = sources.get(link.id);
    if (!entry) sources.set(link.id, { source: link, kinds: [link.kind] });
    else if (!entry.kinds.includes(link.kind)) entry.kinds.push(link.kind);
  }
  return [...sources.values()];
}

/** The "Referenced by" panel of an entity sheet: who links to this entity. */
export function ReferencedBy({ id }: { id: string }) {
  const { t } = useLingui();
  const { data, error } = useBacklinks(id);
  const open = useOpenEntity();
  const kindLabel = useKindLabel();
  const titleId = `referenced-by-${id}`;

  if (error) return <ErrorAlert error={error} />;
  if (!data) return null;
  const rows = bySource(data);

  return (
    <section aria-labelledby={titleId} className="mt-6 grid gap-2">
      <div id={titleId}>
        <SheetTitle>{t`Referenced by`}</SheetTitle>
      </div>
      {rows.length === 0 ? (
        <p className="italic text-text-muted">
          {t`Nothing links here yet. Type @ in any description to link it.`}
        </p>
      ) : (
        <ul className="grid gap-0.5">
          {rows.map(({ source, kinds }) => {
            const section = sectionOfType(source.type);
            const Icon = section?.icon;
            return (
              <li
                key={source.id}
                style={{ '--c': section?.color } as CSSProperties}
                className="flex items-center gap-2 rounded-sm px-2 py-1 hover:bg-active-bg"
              >
                {Icon && <Icon aria-hidden="true" size={16} className="shrink-0 text-(--c)" />}
                {WITHOUT_SCREEN.includes(source.type) ? (
                  <span className="min-w-0 break-words">{source.name}</span>
                ) : (
                  <button
                    type="button"
                    className="min-w-0 break-words text-left hover:text-gold-light"
                    onClick={() => open(source)}
                  >
                    {source.name}
                  </button>
                )}
                <span className="ml-auto font-num text-xs text-text-muted">
                  {kinds.map(kindLabel).join(' · ')}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
