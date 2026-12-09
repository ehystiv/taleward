import { msg } from '@lingui/core/macro';
import type { MessageDescriptor } from '@lingui/core';
import type { MapTool } from '../maps/canvas/types';
import { isMac } from '../search/useSearchShortcut';

/** One row of the Shortcuts topic: alternatives are listed one per entry; "Mod" is Ctrl or Cmd. */
export interface ShortcutRow {
  label: MessageDescriptor;
  keys: string[][];
}

export const globalShortcuts: ShortcutRow[] = [
  { label: msg`Help`, keys: [['F1']] },
  { label: msg`Search everything`, keys: [['Mod', 'K']] },
  {
    label: msg`Undo, redo`,
    keys: [
      ['Mod', 'Z'],
      ['Mod', 'Shift', 'Z'],
    ],
  },
  { label: msg`Dashboard to Rules, in sidebar order`, keys: [['Mod', '1', '…', '0']] },
  { label: msg`Dice tray`, keys: [['D']] },
  { label: msg`New entry in this section`, keys: [['N']] },
  { label: msg`Search this section`, keys: [['/']] },
  { label: msg`Previous, next sheet`, keys: [['←'], ['→']] },
  { label: msg`Close the top dialog`, keys: [['Esc']] },
];

export const mapShortcuts: ShortcutRow[] = [
  { label: msg`Pan, select`, keys: [['H'], ['V']] },
  { label: msg`Add unit`, keys: [['U']] },
  { label: msg`Pin, map link, text area`, keys: [['P'], ['L'], ['T']] },
  { label: msg`Fog brush, fog rectangle`, keys: [['B'], ['R']] },
  { label: msg`Next turn (combat)`, keys: [['Space']] },
  { label: msg`Back to select`, keys: [['Esc']] },
];

export type MapKeyAction = MapTool | 'add-unit';

/** Letter keys of the map screen. */
export const mapKeys: Record<string, MapKeyAction> = {
  h: 'pan',
  v: 'select',
  u: 'add-unit',
  p: 'pin',
  l: 'link',
  t: 'area',
  b: 'fog-brush',
  r: 'fog-rect',
};

/** The letter of a map action, for tooltips. */
export const mapKeyOf = (action: MapKeyAction) =>
  Object.entries(mapKeys)
    .find(([, value]) => value === action)?.[0]
    .toUpperCase();

export const keyName = (key: string) => (key === 'Mod' ? (isMac() ? '⌘' : 'Ctrl') : key);

/** Ctrl (Cmd on macOS) held alone, without Shift or Alt. */
export function hasModKey(event: KeyboardEvent) {
  const mod = isMac() ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
  return mod && !event.altKey && !event.shiftKey;
}
