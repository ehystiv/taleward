import type { EntitySummary } from '../../features/entities/types';

export interface TabsConfig {
  /** Accessible name of the tab list. */
  label: string;
  items: { id: string; label: string }[];
  /** The id of the tab an entity belongs to. */
  of: (entity: EntitySummary) => string;
  /** Lets an entity appear in more than one tab; by default it is only in `of(entity)`. */
  includes?: (entity: EntitySummary, tabId: string) => boolean;
}

export const inTab = (tabs: TabsConfig, entity: EntitySummary, tabId: string) =>
  tabs.includes ? tabs.includes(entity, tabId) : tabs.of(entity) === tabId;

interface SectionTabsProps {
  tabs: TabsConfig;
  /** Entities counted per tab. */
  counts: EntitySummary[];
  value: string;
  onChange: (id: string) => void;
}

/** Tab strip with a count per tab, e.g. quests by status. */
export function SectionTabs({ tabs, counts, value, onChange }: SectionTabsProps) {
  return (
    <div
      role="tablist"
      aria-label={tabs.label}
      className="mb-4 flex gap-4 border-b border-border-faint"
    >
      {tabs.items.map(({ id, label }) => (
        <button
          key={id}
          type="button"
          role="tab"
          aria-selected={id === value}
          onClick={() => onChange(id)}
          className="-mb-px border-b-2 border-transparent py-2 font-display tracking-[0.06em] text-text-muted [font-variant:small-caps] hover:text-text aria-selected:border-gold aria-selected:text-gold-light"
        >
          {label}{' '}
          <span className="font-num text-xs">
            {counts.filter((e) => inTab(tabs, e, id)).length}
          </span>
        </button>
      ))}
    </div>
  );
}
