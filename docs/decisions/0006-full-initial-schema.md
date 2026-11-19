# 0006. Full initial schema

Date: 2026-11-19 · Status: accepted

## Context

PROJECT.md §5.2 defines the whole schema, and migrations are forward-only.

## Decision

`0001_init.sql` creates the complete §5.2 schema, including FTS5 and its sync triggers, in milestone 1, with tests for its constraints.

## Consequences

Later milestones add migrations only for real changes. Unused tables exist early but are empty.
