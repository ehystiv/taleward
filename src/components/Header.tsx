import { Trans, useLingui } from '@lingui/react/macro';
import { CalendarDays, FolderOpen, Settings } from 'lucide-react';
import { LanguageSwitch } from './LanguageSwitch';

const iconButton =
  'inline-grid size-8 place-items-center rounded-sm text-text-secondary hover:bg-active-bg hover:text-gold-light';

export function Header({ campaignName }: { campaignName: string }) {
  const { t } = useLingui();
  return (
    <header className="grid grid-cols-[1fr_auto_1fr] items-center gap-4 border-b border-border-faint px-4 py-3 max-[760px]:grid-cols-[minmax(0,1fr)_auto]">
      <div className="flex items-center gap-2 text-sm text-text-secondary max-[760px]:row-start-2">
        <CalendarDays aria-hidden="true" size={16} />
        <span>
          <Trans>In-game date</Trans>
        </span>
      </div>
      <div className="text-center font-display text-[1.375rem] tracking-[0.06em] text-gold-light max-[760px]:col-span-full max-[760px]:row-start-1 max-[760px]:text-left">
        {campaignName}
      </div>
      <div className="flex items-center justify-end gap-2 max-[760px]:row-start-2">
        <LanguageSwitch />
        <button type="button" className={iconButton} aria-label={t`Open campaign`}>
          <FolderOpen aria-hidden="true" size={16} />
        </button>
        <button type="button" className={iconButton} aria-label={t`Settings`}>
          <Settings aria-hidden="true" size={16} />
        </button>
      </div>
    </header>
  );
}
