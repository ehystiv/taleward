import { msg } from '@lingui/core/macro';
import type { EntityType } from '../bindings';
import {
  BookOpen,
  Flag,
  Gavel,
  Gem,
  Lightbulb,
  LayoutDashboard,
  Map,
  MapPin,
  ScrollText,
  StickyNote,
  Swords,
  Users,
  type LucideIcon,
} from 'lucide-react';

export interface Section {
  to: string;
  /** Path segment under /campaign; empty for the dashboard index. */
  path: string;
  label: ReturnType<typeof msg>;
  empty: ReturnType<typeof msg>;
  icon: LucideIcon;
  /** CSS variable of the category color. */
  color: string;
  /** Entity type shown in this section; tools and the dashboard have none. */
  type?: EntityType;
  /** Rendered after a separator in the sidebar. */
  tool?: boolean;
}

export const sections: Section[] = [
  {
    to: '/campaign',
    path: '',
    label: msg`Dashboard`,
    empty: msg`Nothing to show yet.`,
    icon: LayoutDashboard,
    color: 'var(--gold)',
  },
  {
    to: '/campaign/quests',
    path: 'quests',
    type: 'quest',
    label: msg`Quests`,
    empty: msg`No quests yet.`,
    icon: ScrollText,
    color: 'var(--cat-quest)',
  },
  {
    to: '/campaign/journal',
    path: 'journal',
    type: 'journal',
    label: msg`Journal`,
    empty: msg`No journal entries yet.`,
    icon: BookOpen,
    color: 'var(--cat-journal)',
  },
  {
    to: '/campaign/npcs',
    path: 'npcs',
    type: 'npc',
    label: msg`NPCs`,
    empty: msg`No NPCs yet.`,
    icon: Users,
    color: 'var(--cat-npc)',
  },
  {
    to: '/campaign/factions',
    path: 'factions',
    type: 'faction',
    label: msg`Factions`,
    empty: msg`No factions yet.`,
    icon: Flag,
    color: 'var(--cat-faction)',
  },
  {
    to: '/campaign/places',
    path: 'places',
    type: 'place',
    label: msg`Places`,
    empty: msg`No places yet.`,
    icon: MapPin,
    color: 'var(--cat-place)',
  },
  {
    to: '/campaign/items',
    path: 'items',
    type: 'item',
    label: msg`Items`,
    empty: msg`No items yet.`,
    icon: Gem,
    color: 'var(--cat-item)',
  },
  {
    to: '/campaign/spells',
    path: 'spells',
    type: 'spell',
    label: msg`Weapons & Spells`,
    empty: msg`No weapons or spells yet.`,
    icon: Swords,
    color: 'var(--cat-spell)',
  },
  {
    to: '/campaign/notes',
    path: 'notes',
    type: 'note',
    label: msg`Notes`,
    empty: msg`No notes yet.`,
    icon: StickyNote,
    color: 'var(--cat-note)',
  },
  {
    to: '/campaign/rules',
    path: 'rules',
    type: 'rule',
    label: msg`Rules`,
    empty: msg`No house rules yet.`,
    icon: Gavel,
    color: 'var(--cat-rule)',
  },
  {
    to: '/campaign/map',
    path: 'map',
    label: msg`Map Mode`,
    empty: msg`No maps yet.`,
    icon: Map,
    color: 'var(--gold)',
    tool: true,
  },
  {
    to: '/campaign/idea',
    path: 'idea',
    label: msg`Idea`,
    empty: msg`No ideas yet.`,
    icon: Lightbulb,
    color: 'var(--gold)',
    tool: true,
  },
];

export const sectionOfType = (type: EntityType) => sections.find((s) => s.type === type);

/** The section served at `/campaign/<path>`; the path must exist in `sections`. */
export function sectionAt(path: string): Section {
  const section = sections.find((s) => s.path === path);
  if (!section) throw new Error(`Unknown section: ${path}`);
  return section;
}
