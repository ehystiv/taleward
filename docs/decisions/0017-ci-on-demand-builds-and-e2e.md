# 0017. CI runs builds and e2e on demand
Date: 2026-11-23 · Status: accepted

## Context
Every push to `main` built the app on Linux, Windows and macOS and ran e2e on Linux and Windows. GitHub Actions minutes are limited, and macOS and Windows minutes count several times over.

## Decision
Lint, typecheck, frontend and Rust tests (with coverage) still run on every code push and pull request. The three-OS build runs only from "Run workflow" or on `v*` tags; e2e runs only from "Run workflow", triggered once per milestone before it is called done. Pushes that only change `docs/` or Markdown start no run. Commits are pushed in batches, after every local check passes.

## Consequences
CI no longer catches build or e2e regressions on each push; they surface at the milestone's manual run, so local checks (including `tsc -p e2e`) carry more weight.
