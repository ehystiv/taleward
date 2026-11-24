import { Trans } from '@lingui/react/macro';
import { LanguageSwitch } from '../../components/LanguageSwitch';
import { HelpButton } from '../help/HelpButton';
import { NewCampaignPanel } from './NewCampaignPanel';
import { OpenCampaignPanel } from './OpenCampaignPanel';
import { RecentCampaigns } from './RecentCampaigns';

export function StartPage() {
  return (
    <div className="grid min-h-full grid-rows-[auto_1fr_auto] px-4">
      <div className="flex items-center justify-end gap-2 py-3">
        <HelpButton />
        <LanguageSwitch />
      </div>
      <main className="mx-auto grid w-[min(880px,100%)] gap-6 self-center py-6">
        <header className="grid justify-items-center gap-2 text-center">
          <h1 className="text-[clamp(2rem,6vw,3rem)] tracking-[0.18em] text-gold-light uppercase">
            <Trans>Taleward</Trans>
          </h1>
          <span
            aria-hidden="true"
            className="h-px w-30 bg-linear-to-r from-transparent via-gold to-transparent"
          />
          <p className="text-lg italic text-text-secondary">
            <Trans>Your campaign, kept in one place.</Trans>
          </p>
        </header>
        <div className="grid grid-cols-2 gap-4 max-[680px]:grid-cols-1">
          <NewCampaignPanel />
          <OpenCampaignPanel />
        </div>
        <RecentCampaigns />
      </main>
      <footer className="py-4 text-center text-sm text-text-muted">
        <Trans>Everything stays on this computer. No account needed.</Trans>
      </footer>
    </div>
  );
}
