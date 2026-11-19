# 0001. Quest category tokens
Date: 2026-11-19 · Status: accepted

## Context
PROJECT.md §3.3 requires distinct colors for quest categories (main, side, companion), but §9.1 defines no tokens for them.

## Decision
Add to PROJECT.md §9.1: `--quest-main #e08a4f` (copper), `--quest-side #9fae7e` (moss), `--quest-companion #c78fc2` (orchid). `--cat-quest` stays the Quests section color.

## Consequences
Quest chips, card borders and links use these tokens. No literal colors in components.
