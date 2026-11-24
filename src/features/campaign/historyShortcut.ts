import { inTextField, overlayOpen } from '../help/shortcutGuard';
import type { HistoryDirection } from './history';

/** What a key press asks of the change history, or null when it is not for it right now. */
export function historyShortcut(event: KeyboardEvent): HistoryDirection | null {
  if (!(event.ctrlKey || event.metaKey) || event.altKey) return null;
  const key = event.key.toLowerCase();
  const direction: HistoryDirection | null =
    key === 'z'
      ? event.shiftKey
        ? 'redo'
        : 'undo'
      : key === 'y' && event.ctrlKey && !event.shiftKey
        ? 'redo'
        : null;
  if (!direction) return null;
  return inTextField(event.target) || overlayOpen() ? null : direction;
}
