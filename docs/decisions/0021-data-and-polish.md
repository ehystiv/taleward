# 0021. Data and polish
Date: 2026-11-24 · Status: accepted

## Context
Milestone 11 adds backups, campaign and content-pack export and import, keyboard shortcuts, help, and safe window closing.

## Decision
- A backup is a zip in the campaign's `backups/` folder with the database and the fog PNGs. Images are left out because the app never deletes or changes them. The last 10 automatic backups are kept; manual and before-restore backups are never removed automatically.
- A backup is made when a campaign that changed since the last backup is opened, and on request. There is no timer.
- A restore first saves the current state as a backup, then checks the chosen one, then swaps it in. This also applies when the campaign cannot be opened; unreadable files are kept in a `campaign.damaged-*` folder.
- A campaign zip holds the database and the whole assets folder. The Markdown export goes to a new folder, cannot be imported, leaves out Trash, and uses English section names.
- A content pack is a zip with `manifest.json`, `entities.json`, `maps/` and `images/`. Importing always creates new ids in one undo step, so importing twice makes a second copy.
- A mention of an entity that is left out, trashed ones included, becomes plain text with its name. Initiative, current HP, fog and battle notes are never exported. A world map becomes an ordinary map when the campaign already has one.
- Keyboard shortcuts are fixed (users cannot rebind them). Help is one dialog with topics written from scratch.
- Closing the window saves pending text first; dirty forms count as unsaved. Closing the GM window ends the app and closes the Player Window.
- All data access runs with `networkMode: 'always'`, because the app is offline.

## Consequences
- A backup cannot recover an image deleted by hand; the campaign zip can.
- A session that just ended is backed up at the next opening.
- Pack updates do not merge with earlier imports.
