import '@testing-library/jest-dom/vitest';

// jsdom does not implement scrollTo; the router calls it on navigation.
window.scrollTo = () => {};

// Tauri injects this in the real app; tests only need the asset URL mapping.
Object.assign(window, {
  __TAURI_INTERNALS__: { convertFileSrc: (path: string) => `asset://localhost/${path}` },
});

// jsdom has no ResizeObserver; Radix and dnd-kit only need it to exist.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

// jsdom has no layout; ProseMirror measures ranges and scrolls the caret into view.
const noRects = () => ({ length: 0, item: () => null, [Symbol.iterator]: [][Symbol.iterator] });
const zeroRect = () => ({ x: 0, y: 0, top: 0, left: 0, bottom: 0, right: 0, width: 0, height: 0 });
Range.prototype.getClientRects ??= noRects as unknown as Range['getClientRects'];
Range.prototype.getBoundingClientRect ??= zeroRect as unknown as Range['getBoundingClientRect'];
Element.prototype.getClientRects ??= noRects as unknown as Element['getClientRects'];
document.elementFromPoint ??= () => null;
Element.prototype.scrollIntoView ??= () => {};
