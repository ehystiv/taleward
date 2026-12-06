# 0023. Themed select

Date: 2026-12-05 · Status: accepted

## Context

The native `<select>` popup follows the OS look, so on macOS it clashes with the app theme. The app already has no `alert`, `confirm` or `prompt` calls.

## Decision

Replace every native `<select>` with `src/components/Select.tsx`, built on the Radix Select primitive. Options are passed as `{ value, label }`; the empty string stays a valid value. File pickers stay native (`tauri-plugin-dialog`, ADR 0005).

## Consequences

Tests choose an option with `chooseOption` from `src/test/chooseOption.ts`, not `fireEvent.change`.
