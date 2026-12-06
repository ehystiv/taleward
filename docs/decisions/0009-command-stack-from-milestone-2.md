# 0009. Command stack from milestone 2
Date: 2026-11-19 · Status: accepted

## Context
CLAUDE.md requires every write to go through the undo/redo command stack (`src-tauri/src/undo.rs`), but undo/redo is scheduled for milestone 10.

## Decision
From milestone 2, every data write in the core is a command that knows its inverse and is pushed onto an in-memory stack (at least 20 steps, cleared on campaign close), covered by tests. Only the Undo/Redo UI and shortcuts wait for milestone 10. Campaign create, open and close are not undoable data actions.

## Consequences
No rewrite of writes in milestone 10. Each new write needs an inverse and a test that applying then inverting restores the previous state. Purging an entity or emptying the trash deletes rows for good and clears the whole stack.
