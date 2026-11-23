# 0016. Milestone 7 combat
Date: 2026-11-23 · Status: accepted

## Context
Milestone 7 adds the initiative panel, turns and rounds, HP, conditions and battle notes on combat maps. Conditions, initiative rolls, HP source, scope and the reset rules need fixing before implementation.

## Decision
Conditions come from the game system. Game system files move to `formatVersion` 2 with an optional `conditions` list of `{ key, label, color }`, where `color` is one of the 8 extra-box swatches. Version 1 files still import with no conditions. Built-in presets ship v2: D&D 5e uses the SRD 5.1 condition names as labels only, with no rules text; Generic has a few neutral ones. A campaign keeps its own copy in the new column `stat_templates.conditions`. Tokens may also carry custom conditions with a free label. A condition may have a duration in rounds; it counts down at the start of that combatant's turn and is removed at 0.
Initiative is typed by the GM or filled by a "Roll" button: d20 plus the NPC stat with role `initiative` when the system has one. The frontend draws the random numbers and the core saves them in one command (one undo step). No Rust random dependency.
HP is copied from the NPC's `hp` role stat to the token when it joins initiative, so duplicates of one NPC take damage separately. At 0 HP a combatant is defeated: greyed out and skipped by Next turn.
Combat (initiative panel, battle notes) is available only on combat maps, never on the World Map. "End encounter" clears initiative and the round, and optionally resets HP and conditions.
Battle notes are saved without undo steps or events, because they are typed often; this matches the viewport.

## Consequences
Campaigns stay self-contained, and v1 system files keep importing. Conditions with a duration need round tracking in the turn logic. Duplicates take damage separately, so each copy has its own HP. Battle notes skip undo, so edits to them cannot be undone.
