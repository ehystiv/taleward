import type { ReactNode } from 'react';
import { useLingui } from '@lingui/react/macro';
import { ChevronDown, ChevronUp, Pencil, ScrollText, StickyNote } from 'lucide-react';
import { RichText } from '../../editor/RichText';
import { ghostButton, hint, label } from '../../components/styles';
import type { EntitySummary } from '../entities/types';
import { useOpenEntity } from '../entities/useOpenEntity';
import { useMapPanel } from './api';

interface MapPanelProps {
  mapId: string;
  collapsed: boolean;
  onToggle: () => void;
}

function LinkList({ items, icon }: { items: EntitySummary[]; icon: ReactNode }) {
  const { t } = useLingui();
  const open = useOpenEntity();
  if (items.length === 0) return <p className={hint}>{t`Nothing linked yet.`}</p>;
  return (
    <ul className="flex flex-col gap-1">
      {items.map((item) => (
        <li key={item.id}>
          <button
            type="button"
            className="flex items-center gap-2 text-left hover:text-gold-light"
            onClick={() => open(item)}
          >
            {icon}
            {item.name}
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Collapsible panel under the map: the Place's description and what links to it. */
export function MapPanel({ mapId, collapsed, onToggle }: MapPanelProps) {
  const { t } = useLingui();
  const panel = useMapPanel(mapId).data;
  const open = useOpenEntity();
  const Chevron = collapsed ? ChevronUp : ChevronDown;
  return (
    <section
      aria-label={t`About this place`}
      className="rounded-sm border border-border-faint bg-surface"
    >
      <button
        type="button"
        aria-expanded={!collapsed}
        className="flex w-full items-center gap-2 px-4 py-2 font-display text-text-secondary"
        onClick={onToggle}
      >
        <Chevron aria-hidden="true" size={16} />
        {panel?.place.name ?? t`About this place`}
      </button>
      {!collapsed && panel && (
        <div className="grid gap-6 border-t border-border-faint p-4 md:grid-cols-3">
          <div className="flex flex-col items-start gap-3">
            {panel.body ? (
              <RichText doc={panel.body} />
            ) : (
              <p className={hint}>{t`No description yet.`}</p>
            )}
            <button type="button" className={ghostButton} onClick={() => open(panel.place)}>
              <Pencil aria-hidden="true" size={14} />
              {t`Edit place`}
            </button>
          </div>
          <div className="flex flex-col gap-2">
            <h3 className={label}>{t`Quests`}</h3>
            <LinkList items={panel.quests} icon={<ScrollText aria-hidden="true" size={14} />} />
          </div>
          <div className="flex flex-col gap-2">
            <h3 className={label}>{t`Notes`}</h3>
            <LinkList items={panel.notes} icon={<StickyNote aria-hidden="true" size={14} />} />
          </div>
        </div>
      )}
    </section>
  );
}
