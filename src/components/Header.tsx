import { useLingui } from '@lingui/react/macro';
import { useNavigate } from '@tanstack/react-router';
import { CalendarDays, FolderOpen, Settings } from 'lucide-react';
import { useCampaign, useCloseCampaign } from '../features/campaign/api';
import { formatGameTime } from '../features/campaign/formatGameTime';
import { SearchButton } from '../features/search/SearchButton';
import { SearchPalette } from '../features/search/SearchPalette';
import { LanguageSwitch } from './LanguageSwitch';

const iconButton =
  'inline-grid size-8 place-items-center rounded-sm text-text-secondary hover:bg-active-bg hover:text-gold-light';

export function Header() {
  const { t } = useLingui();
  const navigate = useNavigate();
  const { data: campaign } = useCampaign();
  const close = useCloseCampaign();

  return (
    <header className="grid grid-cols-[1fr_auto_1fr] items-center gap-4 border-b border-border-faint px-4 py-3 max-[760px]:grid-cols-[minmax(0,1fr)_auto]">
      <div className="flex items-center gap-2 text-sm text-text-secondary max-[760px]:row-start-2">
        <CalendarDays aria-hidden="true" size={16} />
        <span className="font-num">
          {campaign && formatGameTime(campaign.gameTime, campaign.calendar)}
        </span>
      </div>
      <div className="text-center font-display text-[1.375rem] tracking-[0.06em] text-gold-light max-[760px]:col-span-full max-[760px]:row-start-1 max-[760px]:text-left">
        {campaign?.name}
      </div>
      <div className="flex items-center justify-end gap-2 max-[760px]:row-start-2">
        <SearchButton />
        <LanguageSwitch />
        <button
          type="button"
          className={iconButton}
          aria-label={t`Open campaign`}
          onClick={() => close.mutate(undefined, { onSuccess: () => navigate({ to: '/' }) })}
        >
          <FolderOpen aria-hidden="true" size={16} />
        </button>
        <button
          type="button"
          className={iconButton}
          aria-label={t`Settings`}
          onClick={() => navigate({ to: '/campaign/settings' })}
        >
          <Settings aria-hidden="true" size={16} />
        </button>
      </div>
      <SearchPalette />
    </header>
  );
}
