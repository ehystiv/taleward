import { useLingui } from '@lingui/react/macro';
import { ActiveQuests } from './ActiveQuests';
import { useDashboard } from './api';
import { LatestJournal } from './LatestJournal';
import { SectionTiles } from './SectionTiles';
import { TimeStrip } from './TimeStrip';

export function DashboardPage() {
  const { t } = useLingui();
  const { data } = useDashboard();
  return (
    <div className="flex max-w-[1080px] flex-col gap-6">
      <h2 className="sr-only">{t`Dashboard`}</h2>
      <TimeStrip />
      {data && (
        <>
          <section aria-labelledby="dashboard-counts">
            <h2
              id="dashboard-counts"
              className="mb-3 border-b border-border-faint pb-2 font-display text-sm text-gold [font-variant:small-caps]"
            >
              {t`Campaign at a glance`}
            </h2>
            <SectionTiles counts={data.counts} />
          </section>
          <div className="grid items-start gap-6 min-[1000px]:grid-cols-[1.15fr_1fr]">
            <ActiveQuests quests={data.activeQuests} />
            <LatestJournal entry={data.latestJournal} />
          </div>
        </>
      )}
    </div>
  );
}
