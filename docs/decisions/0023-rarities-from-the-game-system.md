# 0023. Rarities from the game system
Date: 2026-12-02 · Status: accepted

## Context
Item rarity was a fixed enum with six `--rarity-*` color tokens (ADR 0011), so a campaign could not use its own rarities.

## Decision
- Each game system defines its rarities (`rarities`, ADR 0022). A NULL column in `stat_templates` means the six defaults.
- The core checks a rarity only when it changes. Orphans (rarities removed from the system) stay and show as neutral chips.
- The six default labels are translated only for built-in systems. User systems show labels verbatim.
- The `--rarity-*` tokens are removed. Rarity colors are `BoxColor`. Partly supersedes ADR 0011.

## Consequences
- Chip colors change from the old tokens to the system's `BoxColor`.
- Duplicating a built-in copies its English labels verbatim.
- Orphans persist until the item is edited.
- Older mockups (`section.html`, `sheets.html`) still use the removed `--rarity-*` tokens and render without rarity colors; they are historical.
- System files and packs written now may not open in pre-S4 builds (the `rarities` key is always written; items can carry custom rarities).
