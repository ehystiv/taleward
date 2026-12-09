# 0029. Dice tray with @3d-dice/dice-box

## Context
The GM wants a floating 3D dice tray (d4 to d100) opened from the header or with `D`. Physics and rendering are not worth writing ourselves.

## Decision
- Use `@3d-dice/dice-box` 1.1.4 (MIT; Babylon.js + ammo.js WASM in a Web Worker), wrapped in `src/features/dice/diceArena.ts` so tests mock it at the boundary.
- Its themes and WASM are committed under `public/assets/dice-box/` and served locally; no network.
- CSP gains `script-src 'self' 'wasm-unsafe-eval'` (WASM in the worker) and `'self'` in `connect-src` (asset fetches); the worker is a blob, already allowed.
- Tray state (open, position) lives in a Zustand store; no core data, so no Rust or TanStack Query.

## Consequences
- About 600 KB of assets and a large dependency (Babylon) that loads only when the tray opens.
- Rolls are cosmetic: results are not stored or shared with the Player Window.
- The package ships no types; `dice-box.d.ts` declares the small surface we use.
