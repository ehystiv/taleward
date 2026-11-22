# 0012. Milestone 3 links and search
Date: 2026-11-22 · Status: accepted

## Context
Milestone 3 adds mention chips, "Referenced by" lists and global search. Several entity types have no `--link-*` color token, and the chip, backlink and search behavior needs fixed rules before implementation.

## Decision
Mention chips for types without a `--link-*` token reuse the category color: `--link-quest`, `--link-faction`, `--link-journal`, `--link-note` and `--link-rule` alias `--cat-quest`, `--cat-faction`, `--cat-journal`, `--cat-note` and `--cat-rule` (PROJECT.md §9.1). Only the Description becomes rich text (TipTap) with @ mentions; NPC extra boxes stay plain text. "Referenced by" lists all incoming links (mentions and structured links such as `has_item` and `has_spell`), excluding sources in the Trash. Global search has a header button and a Ctrl/Cmd+K palette, uses FTS5 prefix search over name and description text, and groups results by type. A mention node stores only the target id; chips render the target's current name, so renaming never breaks a link. A chip to a trashed entity renders struck through and inert.

## Consequences
Chips and backlinks need no new color tokens and no per-type styling. Renames need no link rewrite. Search and backlinks depend on the `links` table and FTS5 index being kept in step by the core on every save.
