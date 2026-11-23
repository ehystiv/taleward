# 0014. Milestone 5 time, calendar and journal
Date: 2026-11-23 · Status: accepted

## Context
Milestone 5 adds the in-game clock, a configurable calendar, weather, journal dates and a timeline of events. Calendar rules, edit flow, undo and colors need fixing before implementation.

## Decision
Calendars have fixed month lengths (no leap years). Day 1 of month 1 of the epoch year is the first weekday, and weekdays cycle continuously. The Gregorian preset keeps a 28-day February. The calendar is edited on a "Calendar" page in campaign Settings. Saving clamps the current game time to a valid date but leaves stored journal and event dates unchanged. The header shows weekday, date, time and weather as one button that opens a time dialog, plus quick advance +1 hour and +1 day. Each change is one undo step. Weather is a preset (none, clear, cloudy, rain, storm, fog, snow, wind; Lucide icon and translated label) plus an optional note, stored as JSON in `campaign.weather`. Journal entries have an in-game or real date. The Journal section has a List view (default, sorted by date, no manual ordering) and a Timeline view. Events (history, deadline, session, other) appear only on the Journal Timeline, with in-game journal entries and a "now" line at the current game time. Overdue deadlines are red. Real-dated entries appear only in List view. Event colors reuse tokens: history `--cat-journal`, deadline `--danger`, session `--cat-npc`, other `--text-muted` (`--ev-*` aliases in PROJECT.md §9.1).

## Consequences
Fixed month lengths keep date arithmetic simple and need no leap-year rules. Clamping on save keeps stored dates valid without rewriting history. The `--ev-*` tokens alias existing colors, so the palette gains no new values. Weather as a preset keeps the data typed and translatable.
