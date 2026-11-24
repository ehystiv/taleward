# 0007. Default calendar and startup language
Date: 2026-11-19 · Status: accepted

## Context
PROJECT.md does not define the calendar of a new campaign (configurable calendars arrive in milestone 5) nor the language shown before a campaign is open.

## Decision
New campaigns start with a Gregorian calendar (January–December with Gregorian day counts, weekdays Monday–Sunday, epoch year 1) at year 1, 1 January, 08:00, no weather. The UI language at startup is the one the GM chose last (an app setting, see ADR 0020); without one it follows the OS language (Italian if it starts with "it", else English).

## Consequences
Milestone 5 makes the calendar editable per campaign. The campaign's own `locale` never overrides the app language. The language is stored by the app from milestone 10.
