# 0027. Releases are built from version tags

Date: 2026-12-09 · Status: accepted

## Context

The site sent visitors to build from source. We want installers for Windows, macOS and Linux.

## Decision

`.github/workflows/release.yml` runs on tags `v*` and uses `tauri-action` to build Linux, Windows and macOS (Apple Silicon and Intel). It attaches the installers to a draft GitHub Release. Installers are unsigned. The site links to `releases/latest`.

## Consequences

Publishing the draft is a manual step. Windows and macOS show a warning on first launch until we add code signing. The version in `tauri.conf.json`, `Cargo.toml` and `package.json` must match the tag.
