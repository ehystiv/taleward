# 0025. The core withholds tokens and pins under fog

Date: 2026-12-06 · Status: accepted

## Context
The Player Window received every non-hidden token and pin; only the client's fog mask covered them, so their data was still readable by the players (CLAUDE.md rule 8).

## Decision
A token or pin whose centre is on a covered mask pixel is treated like a hidden one: left out of `player_view` and of forwarded upserts and the active token. After each `FogChanged` of the shown map the core compares what the players know (`Known`) with what is now visible: newly uncovered items are sent as upserts, newly covered ones as removals, then `ActiveTokenChanged` follows. Items outside the map are never covered.

## Consequences
Fog strokes read the map's tokens and pins once per batch. A token is judged by its centre only, so one half under fog shows fully when its centre is clear.
