# 0022. Game system file format
Date: 2026-12-01 · Status: accepted

## Context
The format spec was PROJECT.md §5.3, which is now removed. This ADR is the reference. Code: `src-tauri/src/domain/system.rs` and `src-tauri/src/library.rs`. A rules builder will extend the format to v3.

## Decision
Current format: version 2. File name: `<id>.taleward-system.json`.

```json
{
  "format": "taleward-system",
  "formatVersion": 2,
  "id": "dnd5e",
  "name": "D&D 5e",
  "version": "1.1.0",
  "author": "Taleward",
  "license": "CC-BY-4.0",
  "fields": [
    { "key": "hp_max", "label": "HP max", "type": "number", "role": "hp" },
    { "key": "str", "label": "STR", "type": "number", "group": "Abilities" }
  ],
  "conditions": [ { "key": "poisoned", "label": "Poisoned", "color": "green" } ]
}
```

- Field: `key`, `label`, `type`, optional `role`, optional `group` (a label string).
- Types: `number`, `modifier`, `text`, `dice`, `bool`.
- Roles: `hp`, `initiative`. At most one field per role. Map Mode uses them.
- Condition: `key` (lowercase slug), `label`, `color`. Colors: `blue`, `sage`, `teal`, `magenta`, `rose`, `amber`, `violet`, `green` (`BoxColor`).
- Validation: `format` is `taleward-system`; `formatVersion` is 1 or 2; `id` is non-empty, letters, digits, `-` or `_`; at least one field; field keys non-empty and unique; condition keys unique slugs; condition labels not blank.
- Unknown condition keys are rejected. Unknown other keys are ignored and lost on save.
- Version 1 files import with no conditions. Every file is written back as version 2.
- Built-ins: `generic` (5 conditions) and `dnd5e` (15 conditions), embedded from `src-tauri/systems/`. They cannot be saved, imported over or removed. Duplicate one to edit it.
- Library: `<app data dir>/systems/`, one file per system, written only by the core. Importing an id that exists replaces it. Broken files are listed, not fatal.
- A campaign keeps its own copy in `stat_templates`. Switching systems is explicit: a preview compares fields by key, NPC stats stay stored, and the switch is not on the undo stack.
- Files hold labels only, never rules text from published books.

### Planned (v3)
Approved 2026-12-01. Slices land one by one; this section changes as each one lands. The first slice bumps `formatVersion` to 3. Later additions are optional keys under v3.
- `groups`: `[{ id, label }]`. Array order is display order. Replaces per-field `group`.
- Field keys `default`, `min`, `max`, `help`, all optional.
- Field keys match `[A-Za-z0-9_]`.
- Unknown keys are rejected (`deny_unknown_fields`), not dropped.
- `formula` on `number` and `modifier` fields, evaluated in the core and stored in NPC stats.
- `rarities`: `[{ key, label, color }]`.
- `currencies`: `[string]`.
- `rules`: `[{ key, title, text }]`. Optional condition `description`. Installed as rule entities on request.
- Versions 1 and 2 upgrade to 3 on read.

## Consequences
- Presets and community files use one code path.
- Campaigns stay self-contained.
- Older files stay readable.
- A newer file fails with "unsupported formatVersion" in an older build.
- `rules` adds text to files. Built-ins still carry no published rules text; only user-written or licensed text goes in `rules`.
- Rejecting unknown keys in v3 means a v3 file with a typo fails to import.
