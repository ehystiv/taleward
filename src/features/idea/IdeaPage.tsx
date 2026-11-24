import { useLingui } from '@lingui/react/macro';
import { Tabs } from 'radix-ui';
import { sectionAt } from '../../app/sections';
import { GuidedPath } from './GuidedPath';
import { Scratchpad } from './Scratchpad';

const section = sectionAt('idea');

const tab =
  '-mb-px border-b-2 border-transparent py-2 font-display tracking-[0.06em] text-text-muted [font-variant:small-caps] hover:text-text data-[state=active]:border-gold data-[state=active]:text-gold-light';

/** Idea: a scratchpad for loose thoughts and a seven-step path that turns them into entities. */
export function IdeaPage() {
  const { t, i18n } = useLingui();
  const Icon = section.icon;
  return (
    <section aria-labelledby="section-title" className="flex max-w-4xl flex-col gap-4">
      <h2 id="section-title" className="flex items-center gap-3 text-xl">
        <Icon aria-hidden="true" size={20} style={{ color: section.color }} />
        {i18n._(section.label)}
      </h2>
      <Tabs.Root defaultValue="scratchpad" className="flex flex-col gap-4">
        <Tabs.List aria-label={t`Idea`} className="flex gap-4 border-b border-border-faint">
          <Tabs.Trigger value="scratchpad" className={tab}>
            {t`Scratchpad`}
          </Tabs.Trigger>
          <Tabs.Trigger value="guided" className={tab}>
            {t`Guided path`}
          </Tabs.Trigger>
        </Tabs.List>
        <Tabs.Content value="scratchpad">
          <Scratchpad />
        </Tabs.Content>
        <Tabs.Content value="guided">
          <GuidedPath />
        </Tabs.Content>
      </Tabs.Root>
    </section>
  );
}
