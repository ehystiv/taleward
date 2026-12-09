# 0024. Map CSP, map links without a target, fog saved per operation

Date: 2026-12-05 · Status: accepted

## Context

In the built app the map stayed black: the CSP blocked what PixiJS needs (`eval` for shaders, `blob:` workers, `fetch` of `asset:` images). The map link tool created a link with no target, which the core refused. Fog was saved only after a 1 s pause, so a crash could lose the last strokes.

## Decision

Load `pixi.js/unsafe-eval` instead of allowing `unsafe-eval` in the CSP, and allow `asset:` in `connect-src` and `blob:` in `worker-src`. A link may exist without a target until the GM picks one; its popover removes it if closed without one. Each finished fog operation (rectangle, fill, end of a stroke) is saved at once; the background save still covers strokes in progress and undo.

## Consequences

One PNG write per fog operation, none per brush batch. A failed immediate save leaves the mask dirty, so the background save retries and closing reports the error.
