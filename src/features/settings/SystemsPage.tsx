import { Trans } from '@lingui/react/macro';
import { CampaignSystemPanel } from './CampaignSystemPanel';
import { ImportPanel } from './ImportPanel';
import { SystemsList } from './SystemsList';

export function SystemsPage() {
  return (
    <>
      <div>
        <h1 className="text-2xl">
          <Trans>Game systems</Trans>
        </h1>
        <p className="mt-1 text-text-secondary">
          <Trans>
            A game system decides which stat fields NPCs carry. Import community systems or shape
            your own.
          </Trans>
        </p>
      </div>
      <CampaignSystemPanel />
      <SystemsList />
      <ImportPanel />
    </>
  );
}
