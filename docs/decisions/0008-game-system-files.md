# 0008. Game system files

Date: 2026-11-19 · Status: accepted

## Context

Taleward must support many tabletop systems, with presets made by us and systems made and shared by the community.

## Decision

A game system is a versioned JSON file (`*.taleward-system.json`, PROJECT.md §5.3); version 1 holds the NPC stat fields only. Built-in presets (Generic, D&D 5e) use the same format. The system is picked when a campaign is created (milestone 1) and copied into the campaign; import, export and editing arrive in milestone 2.

## Consequences

One code path loads presets and community files. Campaigns stay self-contained. Adding conditions, currency or rarities later means a new `formatVersion` with a migration path for older files.
