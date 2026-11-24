import { useLingui } from '@lingui/react/macro';
import { Link } from '@tanstack/react-router';
import { Plus } from 'lucide-react';
import type { CSSProperties } from 'react';
import { sectionOfType } from '../../app/sections';
import type { EntityCount } from '../../bindings';
import { goldButton, iconButton } from '../../components/styles';
import { useTileCopy } from './useTileCopy';

function Tile({ entry }: { entry: EntityCount }) {
  const { i18n } = useLingui();
  const copy = useTileCopy()[entry.type];
  const section = sectionOfType(entry.type);
  if (!section) return null;
  const Icon = section.icon;
  const empty = entry.count === 0;
  return (
    <li
      style={{ '--cat': section.color } as CSSProperties}
      className={`flex min-w-0 flex-col gap-2 rounded-md border border-t-2 border-border-faint border-t-(--cat) bg-surface p-3 ${empty ? 'col-span-2 border-dashed max-[480px]:col-span-full' : ''}`}
    >
      <div className="flex items-center justify-between gap-2">
        <Link
          to={section.to}
          className="inline-flex min-w-0 items-center gap-2 font-display text-sm text-text-secondary [font-variant:small-caps] hover:text-text"
        >
          <Icon aria-hidden="true" size={16} className="shrink-0 text-(--cat)" />
          {i18n._(section.label)}
        </Link>
        {empty ? (
          <span className="font-num text-xl text-text-muted">0</span>
        ) : (
          <Link
            to={section.to}
            search={{ new: true }}
            aria-label={copy.create}
            className={`${iconButton} border border-border-subtle text-(--cat)`}
          >
            <Plus aria-hidden="true" size={16} />
          </Link>
        )}
      </div>
      {empty ? (
        <>
          <p className="italic text-text-secondary">{copy.prompt}</p>
          <Link to={section.to} search={{ new: true }} className={`${goldButton} self-start`}>
            <Plus aria-hidden="true" size={16} />
            {copy.first}
          </Link>
        </>
      ) : (
        <span className="font-num text-xl leading-none">{entry.count}</span>
      )}
    </li>
  );
}

/** One tile per section: its count, a link to it and a shortcut to create an entry. */
export function SectionTiles({ counts }: { counts: EntityCount[] }) {
  return (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(168px,1fr))] gap-3">
      {counts.map((entry) => (
        <Tile key={entry.type} entry={entry} />
      ))}
    </ul>
  );
}
