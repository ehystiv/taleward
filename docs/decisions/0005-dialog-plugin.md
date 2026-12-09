# 0005. Dialog plugin

Date: 2026-11-19 · Status: accepted

## Context

Creating or opening a campaign needs a native folder picker, but the frontend must not touch the file system (CLAUDE.md rule 1).

## Decision

Add the official tauri-plugin-dialog, with only the `dialog:allow-open` and `dialog:allow-save` permissions (save is used to export files).

## Consequences

The dialog only returns a path; the core validates it and does all reads and writes. PROJECT.md §7 updated.
