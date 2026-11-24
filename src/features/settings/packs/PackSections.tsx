import { msg } from '@lingui/core/macro';
import { useLingui } from '@lingui/react/macro';
import { Map as MapIcon } from 'lucide-react';
import type { EntityType } from '../../../bindings';
import { sectionOfType } from '../../../app/sections';
import { useEntities } from '../../entities/api';
import { useFolders } from '../../entities/folders';
import { useMaps } from '../../maps/api';
import { SectionTree } from './SectionTree';

/** Ticked ids by section; the scope of maps is `map`, the others are entity types. */
export type PackPicks = Record<string, ReadonlySet<string>>;

const EMPTY: ReadonlySet<string> = new Set();

/** The sections of the sidebar, in order; maps come last. */
const ENTITY_TYPES: EntityType[] = [
  'quest',
  'journal',
  'npc',
  'faction',
  'place',
  'item',
  'spell',
  'note',
  'rule',
];

interface Props {
  picks: PackPicks;
  onPick: (scope: string, next: Set<string>) => void;
}

function EntitySection({ type, picks, onPick }: Props & { type: EntityType }) {
  const { i18n } = useLingui();
  const section = sectionOfType(type)!;
  const items = useEntities(type).data ?? [];
  const folders = useFolders(type).data ?? [];
  return (
    <SectionTree
      label={i18n._(section.label)}
      icon={section.icon}
      color={section.color}
      items={items}
      folders={folders}
      selected={picks[type] ?? EMPTY}
      onChange={(next) => onPick(type, next)}
    />
  );
}

function MapSection({ picks, onPick }: Props) {
  const { i18n } = useLingui();
  const items = useMaps().data ?? [];
  const folders = useFolders('map').data ?? [];
  return (
    <SectionTree
      label={i18n._(msg`Maps`)}
      icon={MapIcon}
      color="var(--gold)"
      items={items}
      folders={folders}
      selected={picks.map ?? EMPTY}
      onChange={(next) => onPick('map', next)}
    />
  );
}

/** Every section of the campaign with tri-state checkboxes for what to put in a pack. */
export function PackSections(props: Props) {
  return (
    <div className="flex flex-col divide-y divide-border-faint">
      {ENTITY_TYPES.map((type) => (
        <EntitySection key={type} type={type} {...props} />
      ))}
      <MapSection {...props} />
    </div>
  );
}
