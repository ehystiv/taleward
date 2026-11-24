# 0007. Default calendar and startup language
Date: 2026-11-19 · Status: accepted

## Context
PROJECT.md does not define the calendar of a new campaign (configurable calendars arrive in milestone 5) nor the language shown before a campaign is open.

## Decision
New campaigns start with a Gregorian calendar (January–December with Gregorian day counts, weekdays Monday–Sunday, epoch year 1) at year 1, 1 January, 08:00, no weather. The UI language at startup follows the OS language (Italian if it starts with "it", else English) and is not persisted.

## Consequences
Milestone 5 makes the calendar editable per campaign. An open campaign's `locale` can override the startup language later. No app-level settings file is needed in milestone 1.
