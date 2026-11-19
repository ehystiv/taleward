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
