# CLAUDE.md

Instructions for Claude Code in this repository. Design decisions live in `docs/decisions/` (ADRs); read the ones that touch your area before starting a feature. The game system file format is in ADR 0022. References to `PROJECT.md` in older ADRs and migrations are historical: that file no longer exists.

## Project

Taleward: an offline desktop campaign manager for tabletop RPG game masters, for Windows, macOS and Linux.
Tauri 2 with a Rust core, React + TypeScript + Vite frontend, local SQLite, PixiJS for the tactical map.

## Language

**Everything is in English**: code, identifiers, comments, docs, ADRs, commit messages, PR descriptions, test names, log messages, and your replies.
The only exception is the Italian translation catalog in `src/locales/it/`.

## Principles

- **KISS.** Pick the simplest solution that meets the acceptance criteria. No speculative abstractions, no "just in case" options, no layers that have a single implementation.
- **Clean and organized.** Small focused files and functions, clear names, one responsibility per module, no dead code, no commented-out code.
- **Patterns with restraint.** Use a pattern only when it removes real complexity, and use the same pattern for the same problem everywhere. Patterns already chosen for this project:
  - Command pattern for writes in the core (it also powers undo/redo).
  - Repository-style query modules in `src-tauri/src/db/`, one per area.
  - Feature folders in the frontend (`src/features/<feature>/`).
  - TanStack Query hooks as the only way the UI reads and writes core data.
  Do not introduce new patterns (event buses, DI containers, generic factories, etc.) without asking first.
- **Comments: brief and clear.** Explain *why*, not *what*. One line is usually enough. No comment blocks that restate the code. Public Rust items get a one-line `///` doc comment.

## Tests

- **Clean and minimal, with high coverage.** Each test checks one behavior, has a descriptive name, and follows arrange / act / assert with no noise.
- Test behavior through public interfaces, not implementation details. No tests for trivial getters, generated code (`bindings.ts`) or third-party libraries.
- Prefer a few table-driven tests (`rstest` cases in Rust, `it.each` in Vitest) over many near-duplicate tests.
- Shared setup lives in small helpers or fixtures (in-memory DB, entity builders); no copy-pasted setup blocks.
- No sleeps, no real network, no reliance on test order; tests must be deterministic and fast.
- Mock only at boundaries (Tauri commands in UI tests); never mock the code under test.
- Coverage targets, enforced in CI: **Rust core ≥ 90% lines**, **frontend ≥ 80% lines**. Raise coverage with meaningful cases (errors, edge cases), not filler.
- E2E tests cover only the main user flows listed in the feature's approved plan.

## How we work

- **One feature at a time.** Milestones 0–11 are done; new work is planned feature by feature. Do not start the next feature before the current one is approved.
- **Mockup before code** for every new screen: propose the mockup, wait for approval, then implement.
- Before starting a feature, write a short plan (acceptance criteria, files touched, new Rust commands, components, tests, which parts run in parallel) and ask for confirmation.
- If a choice is not covered by the approved plan, this file or an ADR, stop and ask. Once decided, record it in `docs/decisions/NNNN-title.md` (context, decision, consequences: 10 lines max).
- Small, frequent commits using Conventional Commits (`feat(maps): add hex grid`).

## Subagents and parallel work

- **Implementation** tasks go to subagents running **Sonnet** (`.claude/agents/implementer.md`).
- **Research and documentation** tasks go to subagents running **Haiku** (`.claude/agents/researcher.md`): reading library docs, checking APIs and versions, writing ADRs, README and help text.
- The main session plans, splits the work, reviews every subagent result against the approved plan, the ADRs and this file, and runs the final checks.
- **Parallelize whenever tasks are independent.** Launch the subagents in the same step instead of one after another. Typical splits:
  - Rust command + its tests ‖ React feature UI against the generated bindings ‖ docs/ADR.
  - Different entity sections in milestone 2 (Places ‖ Items ‖ Weapons/Spells ‖ Notes ‖ Rules) once the shared components exist.
  - Research on two libraries at the same time.
- Do not parallelize tasks that edit the same files, or that depend on a shared change that is not merged yet (for example the DB schema or `bindings.ts`): do that shared change first, then fan out.
- Give each subagent a self-contained brief: goal, files it owns, acceptance criteria, and the checks it must run.

## Commands

```bash
pnpm install                 # frontend dependencies
pnpm tauri dev               # run in development
pnpm tauri build             # production build
pnpm test                    # Vitest
pnpm test:coverage           # Vitest with v8 coverage
cargo llvm-cov --manifest-path src-tauri/Cargo.toml   # Rust coverage
pnpm test:e2e                # WebdriverIO + tauri-driver (Windows and Linux)
pnpm lint && pnpm typecheck  # ESLint + tsc --noEmit
cargo test --manifest-path src-tauri/Cargo.toml
cargo clippy --manifest-path src-tauri/Cargo.toml -- -D warnings
cargo fmt --manifest-path src-tauri/Cargo.toml
```

If a script does not exist yet, add it to `package.json` during milestone 1. Before calling a change done: lint, typecheck, Rust tests and frontend tests must pass.

## Architecture rules (non-negotiable)

1. **Only the Rust core writes to disk.** The frontend runs no SQL and does not use the file system directly.
2. **Generated types.** `src/bindings.ts` is generated by `tauri-specta`: never edit it by hand. Regenerate it after changing a Rust command.
3. **Every write is a transaction** and goes through the undo/redo command stack (`src-tauri/src/undo.rs`).
4. **Links by id.** Text references are TipTap nodes holding the entity id; on every save the core regenerates `mention` rows in `links`.
5. **Typed `data`.** Type-specific JSON is defined in `src-tauri/src/domain/` with `serde`; no untyped free-form fields.
6. **Forward-only migrations**, numbered in `src-tauri/migrations/`. Never edit a released migration.
7. **Map state lives in the core.** Tokens, fog and shown images live in the core and reach both windows as `map://changed` events.
8. **Player Window** must never receive hidden pins or tokens, notes or GM-only descriptions. Filter in the core, not in the frontend.

## Conventions

### Rust
- Errors with `thiserror`: one serializable `AppError` enum; no `unwrap()` outside tests.
- One command module per area in `src-tauri/src/commands/`.
- A new Tauri command needs three edits: register it in `lib.rs`, add it to the command list in `build.rs`, and allow it in `capabilities/default.json` (or `player.json` for the Player Window); `tests/capabilities.rs` fails if one is missing.
- UUID v7 ids as `String`; system timestamps in ISO 8601 UTC.
- Unit tests for every query and for `data` validation, using an in-memory database.

### TypeScript / React
- `strict: true`, no `any`.
- Code organized by feature in `src/features/<feature>/`; shared components in `src/components/`.
- Core data only through TanStack Query hooks over the generated commands; UI state with Zustand.
- Interactive components built on Radix primitives; styling with Tailwind and the tokens in `src/styles/`.
- No hardcoded UI strings: everything goes through Lingui (`en` source, `it` translation).
- Accessibility: focus managed in modals, `Esc` closes, ARIA labels on icon-only buttons.

### Style
- Use only the tokens in `src/styles/tokens.css`; a new color means a new token there (and in `docs/mockups/tokens.css`) plus an ADR.
- Fonts: Cinzel for headings and menus, Cormorant Garamond for body text, IBM Plex Mono for numbers. Icons: Lucide.

### Performance
- Map: no React render per token inside the PixiJS loop; update sprites imperatively.
- Long lists (over 200 cards): virtualize.

## Stack

Prefer these; check versions and APIs against the official docs.

- Shell: Tauri 2, `tauri-plugin-dialog`. Contract: `tauri-specta` + `specta`.
- Core: `rusqlite` (`bundled`, FTS5), `rusqlite_migration`, `serde`, `serde_json`, `uuid` (v7), `image`, `zip`, `sha2`, `thiserror`.
- Frontend: React + TypeScript + Vite, TanStack Router and Query, Zustand, Radix UI + Tailwind CSS 4, dnd-kit, `@tanstack/react-virtual`, TipTap, PixiJS 8 + `pixi-viewport`, Lucide, Lingui, Fontsource fonts.
- Tests and quality: Vitest + Testing Library, `rstest`, `cargo-llvm-cov`, WebdriverIO + `tauri-driver`, ESLint, Prettier, clippy, rustfmt.

## Legal and provenance

- Taleward is inspired **functionally** by an existing commercial GM app. Never use its name, logo, illustrations, textures, icons, extracted assets, UI text, help text or guided-path text.
- Fonts: OFL only. Icons: Lucide (ISC). Map icons: game-icons.net (CC BY 3.0), credited in `CREDITS.md`.
- Sample images: our own or compatibly licensed, never taken from products for sale.
- Built-in game systems contain labels only, never rules text from published books.
- Project license: AGPL-3.0-or-later (`LICENSE`).

## Do not

- Copy the name, text, illustrations, icons or assets of the commercial app we take inspiration from (see "Legal and provenance"). All UI, help and guided-path text is written from scratch.
- Add telemetry or network calls (exception: the updater, which can be disabled).
- Add heavy dependencies without asking; prefer those listed in "Stack".
- Hardcode D&D fields on NPCs: stats come from templates.
- Change the database schema without a new migration and a test.

## Definition of done (per PR or milestone)

- [ ] Meets the acceptance criteria in the approved plan.
- [ ] Mockup approved, if there is a new screen.
- [ ] Rust and frontend tests added and green, clean and minimal; coverage targets met; lint and typecheck clean.
- [ ] Strings in `en` and `it`.
- [ ] Nothing hidden is visible in the Player Window (from milestone 8).
- [ ] Code is simple, organized and lightly commented as described above.
- [ ] ADRs (and this file) updated if anything they describe has changed.
