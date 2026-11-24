# 0019. Items, Trade and Idea transfer
Date: 2026-11-24 · Status: accepted

## Context
Milestone 9 adds the party chest, Trade, and the Idea scratchpad and guided path.

## Decision
- Each campaign has one currency label, default "gp", edited in Settings and stored in `campaign.currency`. System files stay at format version 2.
- Trade is a calculator: it changes no items and is not saved. A trade is fair when the difference is within 10% of the larger side.
- The party chest is the item flag `in_party_chest`, independent of NPC gear. Assigning an item to an NPC adds the existing `has_item` link.
- The scratchpad and the guided-path fields autosave and are not undo steps (PROJECT.md §5.4). The scratchpad is not an entity: it has no backlinks and is not searched.
- Transfer is one undo step. Setting → Place; inciting incident → main Quest; backstory → Note; antagonist → NPC; hooks → Note; fork → two sub-quests of the incident; dungeon → a Place located in the setting, with five child Places (`located_in`). Other relations are @ mentions in the description. Links are set only to steps already transferred and live. A step can be transferred again only when everything it created is trashed or purged.

## Consequences
- Trade results are not saved.
- Scratchpad and guided-path edits are not undone by undo/redo.
