import type { HistoryDirection } from './history';

// Text fields keep their own undo; sliders, checkboxes and radios have none.
const TEXT_FIELD =
  'input:not([type=range], [type=checkbox], [type=radio]), textarea, select, [contenteditable]:not([contenteditable="false"])';
// Open overlays must not have the data changed under them, except panels of a map tool
// (`data-tool-panel`), which stay open while the tool is used.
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
  const blocked = [...document.querySelectorAll(OVERLAY)].some(
    (el) => !el.matches('[data-tool-panel]') && !el.querySelector('[data-tool-panel]'),
  );
  return blocked ? null : direction;
}
