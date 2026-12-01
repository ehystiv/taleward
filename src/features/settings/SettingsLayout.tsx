import { Trans, useLingui } from '@lingui/react/macro';
import { Link, Outlet, useMatchRoute } from '@tanstack/react-router';
import {
  ArrowLeftRight,
  BookMarked,
  CalendarDays,
  ChevronRight,
  Coins,
  Dices,
  History,
  Settings,
} from 'lucide-react';

const item =
  'flex items-center gap-3 rounded-sm border-l-2 border-transparent px-3 py-2 font-display text-sm tracking-[0.06em] text-text-secondary [font-variant:small-caps] hover:bg-active-bg/60 hover:text-text max-[760px]:whitespace-nowrap max-[760px]:border-l-0 max-[760px]:border-b-2';
const active = 'bg-active-bg border-gold! text-gold-light';

/** Frame of the Settings pages; later milestones add their tabs to the sub-nav. */
export function SettingsLayout() {
  const { t } = useLingui();
  // The editor needs room for the fields table and the preview side by side.
  const wide = useMatchRoute()({ to: '/campaign/settings/systems/$systemId' }) !== false;
  return (
    <div
      className={`mx-auto flex w-full flex-col gap-4 p-6 ${wide ? 'max-w-[1600px]' : 'max-w-6xl'}`}
    >
      <div className="flex items-center gap-2 font-display text-sm tracking-[0.04em] text-text-muted">
        <Settings aria-hidden="true" size={14} />
        <span>
          <Trans>Settings</Trans>
        </span>
        <ChevronRight aria-hidden="true" size={14} />
      </div>
      <div className="grid grid-cols-[11rem_minmax(0,1fr)] gap-6 max-[760px]:grid-cols-1 max-[760px]:gap-3">
        <nav
          aria-label={t`Settings pages`}
          className="flex flex-col gap-0.5 self-start max-[760px]:flex-row max-[760px]:overflow-x-auto max-[760px]:border-b max-[760px]:border-border-faint"
        >
          <Link
            to="/campaign/settings/campaign"
            className={item}
            activeProps={{ className: active }}
          >
            <BookMarked aria-hidden="true" size={16} />
            <Trans>Campaign</Trans>
          </Link>
          <Link
            to="/campaign/settings/systems"
            className={item}
            activeProps={{ className: active }}
          >
            <Dices aria-hidden="true" size={16} />
            <Trans>Game systems</Trans>
          </Link>
          <Link
            to="/campaign/settings/calendar"
            className={item}
            activeProps={{ className: active }}
          >
            <CalendarDays aria-hidden="true" size={16} />
            <Trans>Calendar</Trans>
          </Link>
          <Link
            to="/campaign/settings/currency"
            className={item}
            activeProps={{ className: active }}
          >
            <Coins aria-hidden="true" size={16} />
            <Trans>Currency</Trans>
          </Link>
          <Link
            to="/campaign/settings/backups"
            className={item}
            activeProps={{ className: active }}
          >
            <History aria-hidden="true" size={16} />
            <Trans>Backups</Trans>
          </Link>
          <Link
            to="/campaign/settings/transfer"
            className={item}
            activeProps={{ className: active }}
          >
            <ArrowLeftRight aria-hidden="true" size={16} />
            <Trans>Import and export</Trans>
          </Link>
        </nav>
        <div className="flex min-w-0 flex-col gap-5">
          <Outlet />
        </div>
      </div>
    </div>
  );
}
