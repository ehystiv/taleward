# 0011. Rarity tokens and system library
Date: 2026-11-19 · Status: accepted · Partly superseded by 0023

## Context
Item rarity had no color tokens, so borrowed colors clashed with the Move and Delete actions; imported game systems needed a home; empty item stats cluttered sheets.

## Decision
Add to PROJECT.md §9.1: `--rarity-common #a8a090`, `--rarity-uncommon #63b98b`, `--rarity-rare #4f9fd8`, `--rarity-very-rare #c08be8`, `--rarity-legendary #ec8a3c`, `--rarity-artifact #ef7f9a`.
Imported and edited systems live in an app-wide library in the OS app-data folder, written only by the core; each campaign keeps its own copy of the system it uses (PROJECT.md §5.3). Item sheets hide stat boxes that have no value; the edit form still lists every field.

## Consequences
Rarity reads apart from actions; editing or removing a library system never changes an existing campaign, and moving a campaign to a newer system version is an explicit switch; the core gains one app-level folder besides campaign folders.
