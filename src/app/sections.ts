import { msg } from '@lingui/core/macro';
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
    label: msg`Quests`,
    empty: msg`No quests yet.`,
    icon: ScrollText,
    color: 'var(--cat-quest)',
  },
  {
    to: '/campaign/journal',
    path: 'journal',
    label: msg`Journal`,
    empty: msg`No journal entries yet.`,
    icon: BookOpen,
    color: 'var(--cat-journal)',
  },
  {
    to: '/campaign/npcs',
    path: 'npcs',
    label: msg`NPCs`,
    empty: msg`No NPCs yet.`,
    icon: Users,
    color: 'var(--cat-npc)',
  },
  {
    to: '/campaign/factions',
    path: 'factions',
    label: msg`Factions`,
    empty: msg`No factions yet.`,
    icon: Flag,
    color: 'var(--cat-faction)',
  },
  {
    to: '/campaign/places',
    path: 'places',
    label: msg`Places`,
    empty: msg`No places yet.`,
    icon: MapPin,
    color: 'var(--cat-place)',
  },
  {
    to: '/campaign/items',
    path: 'items',
    label: msg`Items`,
    empty: msg`No items yet.`,
    icon: Gem,
    color: 'var(--cat-item)',
  },
  {
    to: '/campaign/spells',
    path: 'spells',
    label: msg`Weapons & Spells`,
    empty: msg`No weapons or spells yet.`,
    icon: Swords,
    color: 'var(--cat-spell)',
  },
  {
    to: '/campaign/notes',
    path: 'notes',
    label: msg`Notes`,
    empty: msg`No notes yet.`,
    icon: StickyNote,
    color: 'var(--cat-note)',
  },
  {
    to: '/campaign/rules',
    path: 'rules',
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
