import { useLingui } from '@lingui/react/macro';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate, useRouter } from '@tanstack/react-router';
import { FolderOpen, Settings } from 'lucide-react';
import { useLayoutEffect, useRef } from 'react';
import { useCampaign, useCloseCampaign } from '../features/campaign/api';
import { saveAllPending, watchAutosaves } from '../features/entities/autosave';
import { DiceButton } from '../features/dice/DiceButton';
import { TimeControls } from '../features/campaign/TimeControls';
import { HelpButton } from '../features/help/HelpButton';
import { PlayerWindowButton } from '../features/player/gm/PlayerWindowButton';
import { SearchButton } from '../features/search/SearchButton';
import { SearchPalette } from '../features/search/SearchPalette';
import { HistoryButtons } from './HistoryButtons';
import { LanguageSwitch } from './LanguageSwitch';

const iconButton =
  'inline-grid size-8 place-items-center rounded-sm text-text-secondary hover:bg-active-bg hover:text-gold-light';

export function Header() {
  const { t } = useLingui();
  const navigate = useNavigate();
  const { data: campaign } = useCampaign();
  const close = useCloseCampaign();
  const router = useRouter();
  const queryClient = useQueryClient();
  const left = useRef(() => {});
  useLayoutEffect(() => () => left.current(), []);

  // Leave first so the screens save what they still hold, then close once every save is done.
  // If one failed, go back: the unsaved text is still in the cache and the toast says why.
  async function closeCampaign() {
    const settled = watchAutosaves(queryClient);
    const unmounted = new Promise<void>((resolve) => (left.current = resolve));
    await navigate({ to: '/' });
    await unmounted;
    const quiet = await settled();
    // A screen whose save failed as it left retains that text a moment later, hence the tick.
    await new Promise((resolve) => setTimeout(resolve, 0));
    const closed =
      quiet &&
      (await saveAllPending(queryClient)) &&
      (await close.mutateAsync().then(
        () => true,
        () => false,
      ));
    if (!closed) router.history.back();
  }

  return (
    <header className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 border-b border-border-faint px-4 py-3 max-[760px]:grid-cols-[minmax(0,1fr)_auto]">
      <div className="min-w-0 max-[760px]:row-start-2">
        <TimeControls />
      </div>
      <div className="min-w-0 truncate text-center font-display text-[1.375rem] tracking-[0.06em] text-gold-light max-[760px]:col-span-full max-[760px]:row-start-1 max-[760px]:text-left">
        {campaign?.name}
      </div>
      <div className="flex items-center justify-end gap-2 max-[760px]:row-start-2">
        <PlayerWindowButton />
        <DiceButton />
        <HistoryButtons />
        <SearchButton />
        <LanguageSwitch />
        <HelpButton />
        <button
          type="button"
          className={iconButton}
          aria-label={t`Switch campaign`}
          title={t`Switch campaign`}
          onClick={() => void closeCampaign()}
        >
          <FolderOpen aria-hidden="true" size={16} />
        </button>
        <button
          type="button"
          className={iconButton}
          aria-label={t`Settings`}
          title={t`Settings`}
          onClick={() => navigate({ to: '/campaign/settings' })}
        >
          <Settings aria-hidden="true" size={16} />
        </button>
      </div>
      <SearchPalette />
    </header>
  );
}
