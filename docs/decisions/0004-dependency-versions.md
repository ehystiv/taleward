# 0004. Dependency versions

Date: 2026-11-19 · Status: accepted

## Context

PROJECT.md §7 says to use latest stable versions, but some current releases are incompatible.

## Decision

Pinned exceptions only: TypeScript 6.x, not 7 (typescript-eslint 8 supports <6.1); rusqlite 0.41, not 0.43 (rusqlite_migration 2.7 requires ^0.41); tauri-specta `=2.0.0-rc.29` and specta `=2.0.0-rc.28`, pinned exactly (Tauri 2 support exists only as RC); vitest and @vitest/coverage-v8 on the same exact version.
Everything else tracks latest stable (Tauri 2.12, Vite 8, React 19, Lingui 6, WebdriverIO 10).

## Consequences

Revisit these pins when upstream releases catch up. Node ≥ 26.12 is required locally and in CI (WebdriverIO 10, Lingui 6).
