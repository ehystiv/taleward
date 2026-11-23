import { useLingui } from '@lingui/react/macro';
import {
  DoorOpen,
  Hand,
  MapPin,
  MousePointer2,
  NotebookPen,
  Paintbrush,
  SquareDashed,
  UserPlus,
} from 'lucide-react';
import type { MapTool } from './canvas/types';
import { GridSettings } from './GridSettings';
import type { GridEditor } from './useGridEditor';
import { ToolButton } from './ToolButton';

interface MapToolbarProps {
  tool: MapTool;
  onTool: (tool: MapTool) => void;
  grid: GridEditor;
  unitOpen: boolean;
  onAddUnit: () => void;
  /** Focuses the battle notes; only combat maps have them. */
  onBattleNotes?: () => void;
}

const Separator = () => <span aria-hidden="true" className="my-1 h-px bg-border-faint" />;

/** The vertical tool strip over the map. */
export function MapToolbar({
  tool,
  onTool,
  grid,
  unitOpen,
  onAddUnit,
  onBattleNotes,
}: MapToolbarProps) {
  const { t } = useLingui();
  const icon = (Icon: typeof Hand) => <Icon aria-hidden="true" size={18} />;
  const choose = (label: string, value: MapTool, Icon: typeof Hand) => (
    <ToolButton
      label={label}
      icon={icon(Icon)}
      pressed={tool === value}
      onClick={() => onTool(value)}
    />
  );
  const later = t`Coming in a later milestone`;
  return (
    <nav
      aria-label={t`Map tools`}
      className="absolute top-3 left-3 flex flex-col rounded-sm border border-border-subtle bg-surface-modal/90 p-1"
    >
      {choose(t`Pan and zoom`, 'pan', Hand)}
      {choose(t`Select`, 'select', MousePointer2)}
      <GridSettings editor={grid} />
      <ToolButton
        label={t`Add unit`}
        icon={icon(UserPlus)}
        pressed={unitOpen}
        onClick={onAddUnit}
      />
      <Separator />
      {choose(t`Pin`, 'pin', MapPin)}
      {choose(t`Map link`, 'link', DoorOpen)}
      {choose(t`Text area`, 'area', SquareDashed)}
      <Separator />
      <ToolButton label={t`Fog brush`} icon={icon(Paintbrush)} unavailable={later} />
      <ToolButton
        label={t`Battle notes`}
        icon={icon(NotebookPen)}
        unavailable={onBattleNotes ? undefined : later}
        onClick={onBattleNotes}
      />
    </nav>
  );
}
