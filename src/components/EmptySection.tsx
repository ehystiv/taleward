import { useLingui } from '@lingui/react/macro';
import type { Section } from '../app/sections';

export function EmptySection({ section }: { section: Section }) {
  const { i18n } = useLingui();
  const Icon = section.icon;
  return (
    <section aria-labelledby="section-title" className="flex max-w-3xl flex-col gap-4">
      <h2 id="section-title" className="flex items-center gap-3 text-xl">
        <Icon aria-hidden="true" size={20} style={{ color: section.color }} />
        {i18n._(section.label)}
      </h2>
      <p className="italic text-text-secondary">{i18n._(section.empty)}</p>
    </section>
  );
}
