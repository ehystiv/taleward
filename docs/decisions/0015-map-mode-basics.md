# 0015. Milestone 6 map mode basics
Date: 2026-11-23 · Status: accepted

## Context
Milestone 6 adds the World Map, map folders, PixiJS rendering, pan and zoom, grids, tokens, pins, map links and text areas. Rendering, tiling, map identity, icons and sync need fixing before implementation.

## Decision
The map canvas uses PixiJS 8 and `pixi-viewport` without `@pixi/react`. One React component owns the Pixi Application and updates sprites imperatively. When a map is created, the core cuts its image into 2048 px WebP tiles under `assets/tiles/<sha256>/<col>_<row>.webp`, and the canvas loads only visible tiles. This avoids GPU texture size limits on integrated GPUs and older WebKitGTK. Every map belongs to one Place (one map per Place) and takes the Place's name. Deleting a map moves its Place to the Trash; restoring the Place brings the map back. A campaign has at most one world map, including one whose Place is in the Trash; the home then offers to restore it. Map links are pins of kind `link`. Pins and links take an optional icon slug from a curated set of 36 game-icons.net SVGs (CC BY 3.0, authors Lorc, Delapouite, Skoll), vendored recolored in `src/assets/map-icons/` at commit `82d9488` with their `license.txt`. Attribution goes in `CREDITS.md` and, from milestone 10, in the in-app credits. The rest of the UI stays Lucide. Every map write emits `map://changed` with a typed `MapChange` delta after commit. Undo and redo emit `Reloaded`. Saving the viewport is not an undo step and emits nothing. Smoothness (at least 55 fps, 8000×8000 map, 40 tokens) is checked with a dev-only benchmark that the GM runs on their laptop, not in CI. Result (2026-11-23, dev benchmark in the browser on the GM's laptop): average 60.0 fps (display cap), 1% low 56.4 fps; passes.

## Consequences
Tiles keep texture uploads small on weak GPUs, at the cost of a tiling step on map creation. One map per Place keeps identity simple and reuses the Place trash flow. The single world map rule needs the restore prompt on the home. Icons add about 36 vendored files and a credits duty. The benchmark is manual, so the smoothness requirement is only checked when the GM runs it.
