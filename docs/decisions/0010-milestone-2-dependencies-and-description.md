# 0010. Milestone 2 dependencies and description
Date: 2026-11-19 · Status: accepted

## Context
Milestone 2 needs SHA-256 hashing for assets (PROJECT.md §6.4) and list virtualization (CLAUDE.md: virtualize over 200 cards). The rich-text editor arrives only in milestone 3.

## Decision
Add `sha2` (Rust) and `@tanstack/react-virtual` (frontend), listed in PROJECT.md §7. In milestone 2 the Description field is a plain multi-line input, saved as a minimal ProseMirror document (one paragraph per line) in `body`, with plain text in `body_text`.

## Consequences
Milestone 3 swaps in TipTap with no data migration. Search over `body_text` works from milestone 2.
