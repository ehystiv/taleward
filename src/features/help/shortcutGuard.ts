// Text fields keep their own undo; sliders, checkboxes and radios have none.
const TEXT_FIELD =
  'input:not([type=range], [type=checkbox], [type=radio]), textarea, select, [contenteditable]:not([contenteditable="false"])';
// Open overlays must not have the data changed under them, except panels of a map tool
// (`data-tool-panel`), which stay open while the tool is used.
const OVERLAY =
  '[role="dialog"], [role="alertdialog"], [role="menu"], [data-radix-popper-content-wrapper]';

export const inTextField = (target: EventTarget | null) =>
  target instanceof Element && !!target.closest(TEXT_FIELD);

/** The restore dialog: every shortcut, even those that work inside dialogs, must wait. */
export const blockingOpen = () =>
  !!document.querySelector('[role="alertdialog"][aria-busy="true"]');

export const overlayOpen = () =>
  [...document.querySelectorAll(OVERLAY)].some(
    (el) => !el.matches('[data-tool-panel]') && !el.querySelector('[data-tool-panel]'),
  );

/** A single key with no Ctrl, Cmd or Alt, pressed once, while nothing is typing or open. */
export function isPlainKey(event: KeyboardEvent) {
  return (
    !event.ctrlKey &&
    !event.metaKey &&
    !event.altKey &&
    !event.repeat &&
    !inTextField(event.target) &&
    !overlayOpen()
  );
}
