# 0022. Game system file format
Date: 2026-12-01 · Status: accepted

## Context
The format spec was PROJECT.md §5.3, which is now removed. This ADR is the reference. Code: `src-tauri/src/domain/system.rs` and `src-tauri/src/library.rs`. The rules builder extends the format to v3, slice by slice.

## Decision
Current format: version 3. File name: `<id>.taleward-system.json`.

```json
{
  "format": "taleward-system",
  "formatVersion": 3,
  "id": "dnd5e",
  "name": "D&D 5e",
  "version": "1.1.0",
  "author": "Taleward",
  "license": "CC-BY-4.0",
  "groups": [ { "id": "abilities", "label": "Abilities" } ],
  "fields": [
    { "key": "hp_max", "label": "HP max", "type": "number", "role": "hp", "default": 10, "min": 1 },
    { "key": "str", "label": "STR", "type": "number", "group": "abilities", "min": 1, "max": 30, "help": "Strength score" }
  ],
  "conditions": [ { "key": "poisoned", "label": "Poisoned", "color": "green" } ],
  "rarities": [ { "key": "rare", "label": "Rare", "color": "blue" } ]
}
```

- Groups: `[{ id, label }]`. Array order is display order. Ids are unique; labels are unique after trim and case-insensitive.
- Field: `key`, `label`, `type`, optional `role`, optional `group` (a group id), optional `default`, `min`, `max`, `help`, `formula`.
- `formula` (number and modifier fields only): numbers, field keys, `+ - * /`, unary minus, parentheses and `floor ceil round abs min max` (`min` and `max` take 1 or more arguments, the others exactly 1; `round` is half away from zero). A name followed by `(` is a function, otherwise a field key. The result is truncated toward zero, so users write `floor` for anything else. The core evaluates it on every NPC save and on a system switch and stores the value in `data.stats`. A missing input or a division by zero leaves the value unset. A computed field has no `default`, `min` or `max`, may read only number and modifier fields (computed ones included), and cycles are rejected; fields that read a cycle are flagged with the cycle keys too. A formula is at most 256 characters, which also bounds nesting. `validate` reports the first problem.
- Field keys match `[A-Za-z0-9_]`.
- Types: `number`, `modifier`, `text`, `dice`, `bool`.
- Roles: `hp`, `initiative`. At most one field per role. Map Mode uses them.
- Condition: `key` (lowercase slug), `label`, `color`. Colors: `blue`, `sage`, `teal`, `magenta`, `rose`, `amber`, `violet`, `green` (`BoxColor`).
- Rarities: `[{ key, label, color }]`. Key is a unique slug, label is not blank, color is a `BoxColor`. Array order is display and sort order. A missing key gives the six defaults `common`, `uncommon`, `rare`, `very_rare`, `legendary`, `artifact`; an explicit `[]` means none. Built-ins omit it and inherit the defaults. Items store the key. Only a changed rarity is checked against the campaign system; orphans are kept, and pack import keeps them.
- Validation: `format` is `taleward-system`; `formatVersion` is 1, 2 or 3; `id` is non-empty, letters, digits, `-` or `_`; at least one field; field keys non-empty and unique; condition keys unique slugs; condition labels not blank.
- Unknown keys are rejected (`deny_unknown_fields`), not dropped.
- Versions 1 and 2 upgrade to 3 on read: version 1 files get no conditions, and the free-text field `group` labels become groups with slug ids (labels matched after trim, case-insensitive; first label seen wins). Every file is written back as version 3.
- Built-ins: `generic`, `dnd5e`, and the open-license systems `pf2e` (ORC), `brp` (ORC), `fate-core` and `fate-accelerated` (CC-BY 3.0), `forged-in-the-dark` (CC-BY 3.0) and `cypher` (CSOL). Their notices are in `CREDITS.md` and their `author` and `license` fields. Embedded from `src-tauri/systems/`. They cannot be saved, imported over or removed. Duplicate one to edit it.
- Library: `<app data dir>/systems/`, one file per system, written only by the core. Importing an id that exists replaces it. Broken files are listed, not fatal.
- A campaign keeps its own copy in `stat_templates`. Switching systems is explicit: a preview compares fields by key, NPC stats stay stored, and the switch is not on the undo stack.
- Files hold labels only, never rules text from published books.

### Planned (v3)
Approved 2026-12-01. Slices land one by one; this section changes as each one lands. Later additions are optional keys under v3.
- `currencies`: `[string]`.
- `rules`: `[{ key, title, text }]`. Optional condition `description`. Installed as rule entities on request.

## Consequences
- Presets and community files use one code path.
- Campaigns stay self-contained.
- Older files stay readable.
- A newer file fails with "unsupported formatVersion" in an older build.
- `rules` adds text to files. Built-ins still carry no published rules text; only user-written or licensed text goes in `rules`.
- Rejecting unknown keys in v3 means a v3 file with a typo fails to import.
- The strict field-key rule also applies on read: v1/v2 library files with keys like `hp-max` show as broken. The file stays untouched on disk and campaign copies are unaffected. Accepted, because it keeps keys usable in formulas.
