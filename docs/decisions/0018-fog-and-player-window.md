# 0018. Milestone 8 fog and Player Window
Date: 2026-11-23 · Status: accepted, partly superseded by 0024 (fog saving) and 0025 (fog hides tokens)

## Context
Milestone 8 adds the Player Window, fog of war and fullscreen images. Players must never receive hidden objects, text, HP or notes, so the filter must live in the core (CLAUDE.md rule 8).

## Decision
- The Player Window is a second Tauri window, fullscreen on a second display when present. "Show this map to players" picks the shown map; the GM can browse other maps privately. The camera fits the whole map. "Send my view" pushes the GM's view once, with no live following. An image (portrait, item, illustration) can be shown fullscreen with the entity name, and the screen can be blanked.
- The core builds a filtered player view and sends it only through its own `player://changed` event. Hidden tokens and pins, text areas, pin descriptions, HP, initiative numbers and battle notes never reach it. The window has its own capability file that allows only player commands. Players see tokens (with condition badges and the turn marker), visible pins and links, the grid and opaque fog.
- Fog is an 8-bit mask, long side at most 2048 px, kept in memory while a map is open. Both windows receive operation deltas (strokes, rectangles, cover all, reveal all). It is saved as a PNG asset (`maps.fog_asset_id`) after a short pause and on close. New maps start fully revealed. Each stroke, rectangle, cover all or reveal all is one undo step, and the mask is snapshotted before it. The GM sees fog at 80% opacity, players fully opaque.
- Player Window state (shown map, image, blank) is in-memory view state, not undo steps.

## Consequences
Filtering in the core keeps hidden data out of the Player Window. Each undo step holds a mask snapshot of up to 4 MiB in memory, so long sessions may need a cap. Player Window state is lost on restart, so the GM sends the map again after reopening.
