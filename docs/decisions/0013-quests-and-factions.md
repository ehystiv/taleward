# 0013. Milestone 4 quests and factions
Date: 2026-11-22 · Status: accepted

## Context
Milestone 4 adds quest status, quest chains, sub-quests and factions with members and relations. Link rules, undo behavior and colors need fixing before implementation.

## Decision
"Continue" on a quest is one undoable step: the quest is marked completed and the next quest is created with the same category and folder, status active, and a `follows` link from the new quest to the previous one. The UI names it with a translated default "<title> (continued)" and opens its edit form. Sub-quests use `sub_quest_of` (child to parent) and are created from the parent's sheet in one step. Chain, sub-quest, membership and relation links are managed by dedicated commands, not by the entity form save, and Duplicate does not copy them. Faction relations are symmetric: one `faction_relation` link per pair, shown on both factions, colored with `--rel-allied`, `--rel-hostile` and `--rel-neutral`. An NPC can belong to several factions; each `member_of` link (NPC to faction) holds its own role text. Faction `color` uses the 8 extra-box swatches (`BoxColor`). The Quests section adds status tabs and a "Chains" view (mockup `docs/mockups/quests-factions.html`).

## Consequences
Form saves cannot change links, so the entity forms stay simple. Chains and relations are plain links, so Referenced by and search need no new model. The `--rel-*` tokens alias existing colors, so the palette gains no new values. Each Continue and link change is one undo step.
