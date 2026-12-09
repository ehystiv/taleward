# 0028. Core-generated text follows the app language
Date: 2026-12-09 · Status: accepted

## Context
Some text is made by the core, not by Lingui: the default calendar, built-in system labels and Markdown export folder names. It was always English.

## Decision
- The core reads the saved app language from `settings.json` (`Locale`, default English) when it creates a campaign or exports Markdown. No new command argument.
- The default calendar and the labels of a built-in system are written in that language when the campaign is created, so they are stored text and do not change later.
- Markdown export folder names use the language at export time. Italian label tables live in `domain/system_locale.rs` and `markdown.rs`.

## Consequences
- A new built-in label needs an entry in `system_locale.rs`; a test fails if one is missing.
- Fixed file names (`Calendar.md`, `Guided path.md`, `Scratchpad.md`) and page headings stay English.
