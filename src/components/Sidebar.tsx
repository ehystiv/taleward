import { useLingui } from '@lingui/react/macro';
import { Link } from '@tanstack/react-router';
import { Fragment } from 'react';
import { sections } from '../app/sections';

const item =
  'flex items-center leading-tight gap-3 rounded-sm border-l-2 border-transparent px-3 py-2 font-display text-sm tracking-[0.06em] text-text-secondary [font-variant:small-caps] hover:bg-active-bg/60 hover:text-text max-[760px]:whitespace-nowrap max-[760px]:border-l-0 max-[760px]:border-b-2';
const active = 'bg-active-bg border-gold! text-gold-light';

export function Sidebar() {
  const { t, i18n } = useLingui();
  return (
    <nav
      aria-label={t`Sections`}
      className="flex flex-col gap-0.5 border-r border-border-faint px-3 py-4 max-[760px]:flex-row max-[760px]:overflow-x-auto max-[760px]:border-r-0 max-[760px]:border-b max-[760px]:p-2"
    >
      {sections.map((s, i) => (
        <Fragment key={s.to}>
          {s.tool && !sections[i - 1]?.tool && (
            <div role="separator" className="mx-2 my-3 h-px bg-border-faint max-[760px]:hidden" />
          )}
          <Link
            to={s.to}
            activeOptions={{ exact: s.path === '' }}
            className={item}
            title={i18n._(s.label)}
            activeProps={{ className: active }}
          >
            <s.icon aria-hidden="true" size={16} style={{ color: s.color }} />
            {i18n._(s.label)}
          </Link>
        </Fragment>
      ))}
    </nav>
  );
}
