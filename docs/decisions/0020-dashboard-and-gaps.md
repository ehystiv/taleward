# 0020. Dashboard and gaps
Date: 2026-11-24 · Status: accepted

## Context
A review of PROJECT.md found requirements that no milestone covered.

## Decision
- Milestone 10 becomes "Dashboard and gaps". "Data and polish" becomes milestone 11.
- The updater is left for the release: no network code in the app until releases are public.
- License: AGPL-3.0-or-later. Content packs: the format is defined in milestone 11 together with exporting a selection as a pack.
- The language and the recent campaigns (at most 10) are app settings in the OS app-data folder, not campaign data, so they are not undo steps. The saved language replaces ADR 0007's rule for the startup language. Renaming a campaign does not rename its folder.
- A place has at most one parent (`located_in`). Notes link to places (`note_of`); a map is covered by its place.
- `--text-muted` becomes `#94826f` so muted text passes WCAG AA on every background (checked by a test).
- The campaign background sits behind the shell under a veil of `--surface-deep` at 92%: over a white image `--text` keeps 12.9:1 and `--text-muted` 4.7:1. It is not drawn on the map canvas or in the Player Window.
- Undo and redo shortcuts do nothing in text fields or while a dialog, popover or menu is open; open sheets and maps that an undo removes close.

## Consequences
- Language and recent-campaign changes are not undone by undo/redo.
- Renaming a campaign leaves its folder name unchanged.
