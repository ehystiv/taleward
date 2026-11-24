import type { HistoryDirection } from './history';

// Text fields keep their own undo; open overlays must not change the data under them.
const TEXT_FIELD = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])';
const OVERLAY =
  '[role="dialog"], [role="alertdialog"], [role="menu"], [data-radix-popper-content-wrapper]';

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
  if (event.target instanceof Element && event.target.closest(TEXT_FIELD)) return null;
  return document.querySelector(OVERLAY) ? null : direction;
}
