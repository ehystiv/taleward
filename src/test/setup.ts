import '@testing-library/jest-dom/vitest';

// jsdom does not implement scrollTo; the router calls it on navigation.
window.scrollTo = () => {};
