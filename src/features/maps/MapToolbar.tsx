import { useLingui } from '@lingui/react/macro';
import {
  DoorOpen,
  Hand,
  MapPin,
  MousePointer2,
  NotebookPen,
  Paintbrush,
  Square,
  SquareDashed,
  UserPlus,
} from 'lucide-react';
import type { FogMode } from '../../bindings';
import type { FogBrush, MapTool } from './canvas/types';
import { mapKeyOf } from '../help/shortcuts';
import { FogOptions } from './FogOptions';
import { GridSettings } from './GridSettings';
import type { GridEditor } from './useGridEditor';
import { ToolButton } from './ToolButton';

interface MapToolbarProps {
  tool: MapTool;
  onTool: (tool: MapTool) => void;
  grid: GridEditor;
  fog: FogBrush;
  onFog: (brush: FogBrush) => void;
  onFogFill: (mode: FogMode) => void;
  unitOpen: boolean;
  onAddUnit: () => void;
  /** Focuses the battle notes; only combat maps have them. */
  onBattleNotes?: () => void;
}

const Separator = () => (
  <span aria-hidden="true" className="my-1 h-px self-stretch bg-border-faint" />
);

/** The vertical tool strip over the map. */
export function MapToolbar({
  tool,
  onTool,
  grid,
  fog,
  onFog,
  onFogFill,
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
      title={`${label} (${mapKeyOf(value)})`}
      onClick={() => onTool(value)}
    />
  );
  const needsCombat = t`Battle notes need a combat map`;
  return (
    <nav
      aria-label={t`Map tools`}
      className="absolute top-3 left-3 flex max-h-[calc(100%-1.5rem)] flex-col flex-wrap content-start rounded-sm border border-border-subtle bg-surface-modal/90 p-1"
    >
      {choose(t`Move view`, 'pan', Hand)}
      {choose(t`Select`, 'select', MousePointer2)}
      <Separator />
      {choose(t`Pin`, 'pin', MapPin)}
      {choose(t`Map link`, 'link', DoorOpen)}
      {choose(t`Text area`, 'area', SquareDashed)}
      <ToolButton
        label={t`Add unit`}
        icon={icon(UserPlus)}
        pressed={unitOpen}
        title={`${t`Add unit`} (${mapKeyOf('add-unit')})`}
        onClick={onAddUnit}
      />
      <Separator />
      <FogOptions tool={tool} brush={fog} onBrush={onFog} onFill={onFogFill}>
        {choose(t`Fog brush`, 'fog-brush', Paintbrush)}
        {choose(t`Fog rectangle`, 'fog-rect', Square)}
      </FogOptions>
      <GridSettings editor={grid} />
      <ToolButton
        label={t`Battle notes`}
        icon={icon(NotebookPen)}
        unavailable={onBattleNotes ? undefined : needsCombat}
        onClick={onBattleNotes}
      />
    </nav>
  );
}
