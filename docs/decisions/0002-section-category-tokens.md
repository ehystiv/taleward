# 0002. Section category tokens
Date: 2026-11-19 · Status: accepted

## Context
Journal, Factions, Notes and Rules have no `--cat-*` token, so they fall back to gold, which is also the accent color.

## Decision
Add to PROJECT.md §9.1: `--cat-journal #b8956a`, `--cat-faction #7d9cc0`, `--cat-note #b0a48c`, `--cat-rule #74a88e`.

## Consequences
Every section has its own category color for cards, counters and backlinks. Gold stays reserved for accents and headings.
