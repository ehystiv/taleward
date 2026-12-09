# 0003. GM fog opacity
Date: 2026-11-19 · Status: accepted

## Context
The GM must see what lies under the fog to run the scene. Players must not.

## Decision
The GM window draws fog at 80% opacity; the Player Window draws it fully opaque. Filtering stays in the core (CLAUDE.md rule 8); only rendering opacity differs.

## Consequences
The GM can edit and plan under fog. No test asserts that the Player Window fog is opaque; `playerScene.ts` sets the alpha to 1.
