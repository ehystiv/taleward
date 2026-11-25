# Taleward — Project Specification

> An open source, offline desktop campaign manager for tabletop RPG game masters.
> Functionally inspired by an existing commercial product (see §11). It does **not** copy its name, text, illustrations, logo or assets.

---

## 1. Goal

A desktop app (Windows, macOS, Linux) that keeps a whole RPG campaign in one place:
quests, NPCs, factions, places, items, weapons and spells, journal, notes, house rules and tactical maps,
**all linked together** and stored locally.

Principles:

1. **Offline and local.** No accounts, no server. One campaign = one `.sqlite` file + one `assets/` folder.
2. **System-agnostic.** NPC stats come from per-campaign templates (D&D 5e, 7th Sea, L'Ultima Torcia, …), not hardcoded fields.
3. **Everything links.** Any text can reference other entities; every entity shows what references it.
4. **Built for the table.** The GM finds anything in one click while players wait.
5. **Two screens.** One window for the GM, one for the players showing only what the GM reveals.

Out of scope (for now): cloud sync, multi-user, online VTT play, bundled third-party content.

---

## 2. Glossary

| Term | Meaning |
| --- | --- |
| Campaign | One `.sqlite` file with all data, plus its `assets/` folder |
| Entity | Any campaign element: quest, NPC, faction, place, item, weapon/spell, journal entry, note, rule |
| Card | An entity's tile in a section grid |
| Sheet | Modal detail view of an entity, with prev/next navigation |
| Map | Navigable image tied to a place, with grid, tokens, pins, fog |
| World Map | The campaign's main map (only one) |
| Token | An NPC or item instance placed on a map (two goblins = two tokens) |
| Pin | Map marker with a note and an optional link |
| Collection | The campaign's image gallery, reusable from any image field |
| Player Window | Second window meant for a table-facing screen |
| Game system | A campaign's ruleset as Taleward sees it; in version 1 its NPC stat template. Shareable as a file |

---

## 3. Features

Format: description + acceptance criteria (AC). Features marked **[+]** go beyond the reference product.

### 3.1 Shared section structure

Every section (Quests, Journal, NPCs, Factions, Places, Items, Weapons/Spells, Notes, Rules) shares:

- Card grid with image, title, 1–2 metadata fields, actions.
- **Nestable** folders per section; drag and drop to reorder and move (touch included).
- Title search within the section; results expand the folders that contain them.
- Floating `+` button to create.
- Actions: Edit, Move, Duplicate (where it makes sense), Delete (to Trash).
- Modal sheet with prev/next arrows within the section.
- Favorites (star).
- Alternative table view **[+]**.

AC:
- Create, edit, duplicate, move to folder and delete an entity in every section.
- Ordering persists across restarts.
- Deleted entity → appears in Trash, restorable until Trash is emptied.

### 3.2 Dashboard

- Header: campaign name, in-game date, time and weather.
- Per-section counters, each with a quick `+`.
- Most recent active quests, latest journal entry.
- Empty section → prompt to create the first entity.

### 3.3 Quests

- Fields: title, cover image, category (main, side, companion — distinct colors, `--quest-*` tokens), checklist objectives, reward, XP, description.
- Status: active, completed, failed (separate tabs, one-click change).
- On completion: "done" or "continue". "Continue" creates a new quest linked to the previous one (`follows` link).
- Chain navigation with arrows in the sheet; tree view of chains and sub-quests **[+]**.

AC: completing a quest with "continue" creates the next one already linked and navigable both ways.

### 3.4 Journal and Notes

- Entries with image, date (real or in-game, selectable **[+]**), rich text.
- Journal: List view and Timeline view sorted by date.
- Timeline shows in-game entries and events, with a "now" line at the current game time; real-dated entries appear only in List view.
- Notes: free notes, linkable to a place or map.

### 3.5 NPCs

- Technical part: fields defined by the campaign **stat template** (see §5.3), shown to users as the **game system**. Built-in systems: D&D 5e and Generic. The system is chosen when the campaign is created and can be switched later.
- Linked lists: attacks, spells, gear (links to Weapons/Spells and Items), with free-text fallback.
- Descriptive part: description + extra boxes with title, text and color (8 colors).
- "Referenced by" panel (backlinks) **[+]**.

AC: switching the campaign template loses no data (unused fields stay in `data` and show as "other fields").

### 3.6 Factions

- Members (NPCs) with a free-text role (e.g. "Captain", "Spy").
- Add members from a grid picker of existing NPCs, or create a new NPC directly in the faction.
- Faction relations (allied, hostile, neutral) **[+]**. Relations are symmetric (one link per pair, shown on both factions), and an NPC can belong to several factions, each with its own role.

### 3.7 Places

- Types: standard place, interactive map, world map (unique).
- Nesting (region > city > building) **[+]**.
- On the world map, a link to a place opens its map on double-click.

### 3.8 Items

- Rarity (common, uncommon, rare, very rare, legendary, artifact), value, weight, attack, range, attack bonus, description.
- Assign to an NPC or to the **party chest**.
- **Trade**: catalog with search and sorting; "player offer" and "received offer" columns with quantity, price and total; free rows with a value; difference and fair-trade indicator. Trade is a calculator: it changes no items.

### 3.9 Weapons and spells (Grimoire)

- Kind (weapon, spell, ability), range, area (diameter), duration, damage, concentration, effect, "at higher levels".
- Assignable to NPCs.

### 3.10 House rules

- List of rules with title and text; searchable and linkable.

### 3.11 Idea: scratchpad and guided path

- **Scratchpad**: one rich-text area, autosaved.
- **Guided path** in 7 steps: setting, inciting incident, backstory, antagonist (name, look, motivation), PC hooks, narrative fork (two outcomes), five-room dungeon.
- Each step: short tip, clickable suggestion chips, text field.
- "Transfer" button on each step, one undo step **[+ defined behavior]**: setting → Place; inciting incident → main Quest; backstory → Note; antagonist → NPC; PC hooks → Note; fork → two sub-quests of the incident; dungeon → a Place located in the setting with five child Places. Other relations are mentions in the description; links are set only to steps already transferred (ADR 0019).
- All tips and suggestions are written by us (see §11).

### 3.12 Time and calendar

- In-game date, time and weather in the header, editable from a dialog.
- **Configurable** calendar: month names and lengths, weekdays, starting year **[+]**.
- Events with in-game dates: historical, deadlines, sessions. Chronological view **[+]**.
- Quick time advance (+1 hour, +1 day) **[+]**.
- Calendars have fixed month lengths (no leap years); day 1 of month 1 of the epoch year is the first weekday, and weekdays cycle continuously. Weather is a preset (none, clear, cloudy, rain, storm, fog, snow, wind) plus an optional note.

### 3.13 Links in text

- In the editor, `@` opens entity autocomplete, filterable by type.
- The link is a node holding the entity **id**: renaming breaks nothing.
- Rendering: chip with thumbnail and per-type color; click → quick view with key information (attack stats included for weapons and items).
- On every save the `mention` links are regenerated; every sheet shows "Referenced by".
- Formatting: bold, italic, lists, headings, quotes.

### 3.14 Map Mode

A separate screen with its own tools.

**Home**: World Map banner (or a prompt to create it); grid of other maps with folders and search.

**Inside a map**:

| Tool | Behavior |
| --- | --- |
| Pan and zoom | Wheel and drag; zoom is saved per map |
| Grid | Square or hex, size, offset, opacity, color; two-point calibration **[+]** |
| Add unit | Grid picker of NPCs and items, filterable; create on the fly if missing |
| Tokens | Draggable, size in cells (1×1 … 4×4), border colored by alignment, conditions **[+]** |
| Pins | Color (8), optional icon from the map icon set, description, link to an entity or another map, visible/hidden, right-click to delete |
| Map links | Clickable doors to another map (pins of kind `link`, icon from the map icon set), chosen from a gallery; resizable |
| Text areas | Rectangle with a description of the zone |
| Fog of war | Brush and rectangle, reveal/cover modes, "cover all", "reveal all"; drawn at 80% opacity for the GM, fully opaque in the Player Window |
| Battle notes | Scratchpad for the current fight (combat maps only) |
| Panel below the map | Place description (shared with the Places section), linked quests, linked notes |

Click priority: pins, tokens and map links win over text areas.

**Initiative** (combat maps only, not on the World Map):

- Drag tokens into the initiative panel.
- Each row: avatar, name, initiative, current/max HP with bar, damage/heal field, duplicate, remove.
- Auto-sort; active turn and round counter **[+]**; next-turn shortcut **[+]**.
- Typing an initiative value centers the map on that combatant and highlights it.
- Roll fills empty initiatives with d20 + the `initiative` role stat; HP is copied from the `hp` role stat when a token joins; at 0 HP a combatant is defeated and skipped; conditions can have a duration in rounds.

**Player Window [+]**:

- Second window (fullscreen on another monitor if available).
- Shows the active map with fog applied, without hidden pins/tokens and without notes.
- Can show a fullscreen image (NPC portrait, illustration, item) on GM command.
- Players see the map the GM shows (camera fits the map; the GM can send their view once), visible tokens with conditions and the turn marker, visible pins and links (icon, color, label), grid and opaque fog; never hidden objects, text areas, descriptions, HP or notes.
- Synced in real time from the core (see §6.3).

Map Mode AC:
- An 8000×8000 px map with 40 tokens stays smooth (≥ 55 fps on a mid-range laptop) while panning and zooming.
- Fog drawn by the GM appears in the Player Window within 100 ms.
- Closing and reopening the campaign restores fog, tokens, pins, zoom and initiative.

### 3.15 Settings, backup, help

- Create, open, rename a campaign; recent campaigns list.
- Export: zip with `.sqlite` + `assets/`; Obsidian-compatible markdown export (`[[Name]]`) **[+]**; zip import.
  - Zip import checks the database structure and rejects unsafe paths.
  - Markdown export: English section names, one folder per section, includes the guided path, leaves out Trash.
- Rotating backups **[+]**: zip in `backups/` with the database and fog PNGs (no images), last 10 kept. Made when a changed campaign is opened and on request.
  - Restore saves the current state first, then checks the chosen backup and swaps it in. Unreadable current files are kept in `campaign.damaged-<date>/`.
  - An interrupted restore is finished or undone at the next opening.
- **Content pack import [+]**: `*.taleward-pack.zip`, format version 1: `manifest.json`, `entities.json`, `maps/<id>.json`, `images/<sha256>.<ext>`. Import creates new ids in one undo step.
- **Game system files [+]**: import and export a game system as a versioned JSON file (§5.3) so the community can share systems; the built-in presets ship in the same format.
- Custom background, language, fixed keyboard shortcuts (not rebindable), built-in help dialog (`F1`).
- Closing the window saves pending text; if a form has unsaved changes, it asks first. Closing the GM window ends the app and closes the Player Window.
- Undo/redo (at least 20 steps) for data actions.
- Unobtrusive toasts; themed confirmation dialogs; `Esc` always closes the topmost dialog.
- Accessibility: keyboard focus management, screen reader labels, WCAG AA contrast for body text.

---

## 4. Non-functional requirements

| Area | Requirement |
| --- | --- |
| Performance | Startup < 2 s; opening a campaign with 2,000 entities < 1 s; search < 100 ms |
| Reliability | Every write is a transaction; no data loss on forced quit |
| Portability | A campaign can be copied as a folder and opened on another OS |
| Privacy | No telemetry, no network calls except the update check (can be disabled) |
| Languages | English and Italian at first release; structure ready for more |
| Tests | Clean, minimal tests; line coverage ≥ 90% for the Rust core and ≥ 80% for the frontend, enforced in CI; main flows covered by end-to-end tests |

---

## 5. Data model

### 5.1 Choices

- One `entities` table for all types; type-specific fields live in `data` (JSON validated in Rust with `serde`).
- Relations live in `links`.
- Rich text stored as ProseMirror JSON (`body`), with derived plain text (`body_text`) for FTS5 search.
- IDs: UUID v7 (time-ordered) as text.
- System timestamps in ISO 8601 UTC; in-game dates as their own structure (see `campaign.calendar`).

### 5.2 Schema (SQLite)

```sql
CREATE TABLE campaign (
  id                  TEXT PRIMARY KEY,
  name                TEXT NOT NULL,
  locale              TEXT NOT NULL DEFAULT 'en',
  calendar            TEXT NOT NULL,       -- JSON: months, weekdays, epoch year
  game_time           TEXT NOT NULL,       -- JSON: { year, month, day, hour, minute }
  weather             TEXT,
  currency            TEXT NOT NULL DEFAULT 'gp',
  stat_template_id    TEXT,
  background_asset_id TEXT,
  created_at          TEXT NOT NULL,
  updated_at          TEXT NOT NULL
);

CREATE TABLE entities (
  id              TEXT PRIMARY KEY,
  type            TEXT NOT NULL CHECK (type IN
                   ('quest','npc','faction','place','item','spell','journal','note','rule')),
  name            TEXT NOT NULL,
  image_asset_id  TEXT REFERENCES assets(id),
  body            TEXT,                    -- ProseMirror JSON
  body_text       TEXT,                    -- plain text for FTS
  data            TEXT NOT NULL DEFAULT '{}', -- type-specific JSON
  folder_id       TEXT REFERENCES folders(id) ON DELETE SET NULL,
  favorite        INTEGER NOT NULL DEFAULT 0,
  sort            REAL NOT NULL DEFAULT 0,
  deleted_at      TEXT,
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL
);
CREATE INDEX entities_type ON entities(type, deleted_at, folder_id, sort);

CREATE VIRTUAL TABLE entities_fts USING fts5(
  name, body_text, content='entities', content_rowid='rowid'
);
-- sync triggers on insert/update/delete

CREATE TABLE links (
  from_id   TEXT NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
  to_id     TEXT NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
  kind      TEXT NOT NULL CHECK (kind IN
             ('mention','member_of','follows','sub_quest_of','located_in',
              'owned_by','has_spell','has_item','faction_relation','note_of')),
  role      TEXT,                          -- e.g. faction role, relation type
  sort      REAL NOT NULL DEFAULT 0,
  PRIMARY KEY (from_id, to_id, kind)
);
CREATE INDEX links_to ON links(to_id, kind);

CREATE TABLE folders (
  id        TEXT PRIMARY KEY,
  scope     TEXT NOT NULL,                 -- entity type or 'map'
  name      TEXT NOT NULL,
  parent_id TEXT REFERENCES folders(id) ON DELETE CASCADE,
  sort      REAL NOT NULL DEFAULT 0
);

CREATE TABLE stat_templates (
  id     TEXT PRIMARY KEY,
  name   TEXT NOT NULL,
  fields TEXT NOT NULL,                    -- JSON, see §5.3
  conditions TEXT NOT NULL DEFAULT '[]'  -- JSON, see §5.3
);

CREATE TABLE assets (
  id            TEXT PRIMARY KEY,
  sha256        TEXT NOT NULL UNIQUE,
  file_name     TEXT NOT NULL,             -- assets/<sha256>.<ext>
  mime          TEXT NOT NULL,
  width         INTEGER,
  height        INTEGER,
  in_collection INTEGER NOT NULL DEFAULT 1,
  created_at    TEXT NOT NULL
);

CREATE TABLE maps (
  id             TEXT PRIMARY KEY,
  place_id       TEXT NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
  kind           TEXT NOT NULL CHECK (kind IN ('interactive','world')),
  is_combat      INTEGER NOT NULL DEFAULT 0,
  image_asset_id TEXT NOT NULL REFERENCES assets(id),
  width          INTEGER NOT NULL,
  height         INTEGER NOT NULL,
  grid           TEXT NOT NULL,            -- JSON: { shape, size, offsetX, offsetY, color, opacity, visible }
  fog_asset_id   TEXT REFERENCES assets(id), -- PNG mask
  viewport       TEXT,                     -- JSON: { x, y, zoom }
  battle_notes   TEXT,
  folder_id      TEXT REFERENCES folders(id) ON DELETE SET NULL,
  sort           REAL NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX one_world_map ON maps(kind) WHERE kind = 'world';

CREATE TABLE map_tokens (
  id            TEXT PRIMARY KEY,
  map_id        TEXT NOT NULL REFERENCES maps(id) ON DELETE CASCADE,
  entity_id     TEXT REFERENCES entities(id) ON DELETE SET NULL,
  label         TEXT,
  x REAL NOT NULL, y REAL NOT NULL,
  size          INTEGER NOT NULL DEFAULT 1, -- in cells
  alignment     TEXT NOT NULL DEFAULT 'neutral' CHECK (alignment IN ('ally','enemy','neutral')),
  hp            INTEGER, hp_max INTEGER,
  initiative    REAL,
  in_initiative INTEGER NOT NULL DEFAULT 0,
  conditions    TEXT NOT NULL DEFAULT '[]',
  hidden        INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE map_pins (
  id               TEXT PRIMARY KEY,
  map_id           TEXT NOT NULL REFERENCES maps(id) ON DELETE CASCADE,
  x REAL NOT NULL, y REAL NOT NULL,
  color            TEXT NOT NULL,
  label            TEXT,
  body             TEXT,                   -- ProseMirror JSON
  target_entity_id TEXT REFERENCES entities(id) ON DELETE SET NULL,
  target_map_id    TEXT REFERENCES maps(id) ON DELETE SET NULL,
  scale            REAL NOT NULL DEFAULT 1,
  hidden           INTEGER NOT NULL DEFAULT 0,
  kind             TEXT NOT NULL DEFAULT 'pin' CHECK (kind IN ('pin','link')),  -- link = map link
  icon             TEXT                    -- slug from the map icon set, optional
);

CREATE TABLE map_areas (
  id       TEXT PRIMARY KEY,
  map_id   TEXT NOT NULL REFERENCES maps(id) ON DELETE CASCADE,
  geometry TEXT NOT NULL,                  -- JSON: rect { x, y, w, h }
  body     TEXT
);

CREATE TABLE encounters (
  map_id          TEXT PRIMARY KEY REFERENCES maps(id) ON DELETE CASCADE,
  round           INTEGER NOT NULL DEFAULT 1,
  active_token_id TEXT REFERENCES map_tokens(id) ON DELETE SET NULL
);

CREATE TABLE events (
  id        TEXT PRIMARY KEY,
  game_date TEXT NOT NULL,                 -- JSON, same shape as campaign.game_time
  title     TEXT NOT NULL,
  body      TEXT,
  kind      TEXT NOT NULL CHECK (kind IN ('history','deadline','session','other'))
);

CREATE TABLE guided_path (
  step INTEGER PRIMARY KEY,                -- 1..7
  data TEXT NOT NULL                       -- JSON with the step fields
);

CREATE TABLE scratchpad (
  id   INTEGER PRIMARY KEY CHECK (id = 1),
  body TEXT
);
```

### 5.3 `data` content per type

| Type | Fields |
| --- | --- |
| `quest` | `category` (main, side, companion), `status` (active, completed, failed), `objectives[] {id, text, done}`, `reward`, `xp` |
| `npc` | `stats {<template key>: value}`, `extra_boxes[] {id, title, text, color}`, `notes_attacks`, `notes_spells`, `notes_gear` (text fallbacks) |
| `faction` | `color` (one of the 8 extra-box swatches, `BoxColor`), `motto` |
| `place` | `place_kind` (standard, map) |
| `item` | `rarity`, `value` (number, currency from settings), `weight`, `attack`, `range`, `attack_bonus`, `in_party_chest` |
| `spell` | `spell_kind` (weapon, spell, ability), `range`, `area`, `duration`, `damage`, `concentration`, `higher_levels` |
| `journal` | `date_kind` (real, game), `date` |
| `note` | — |
| `rule` | — |

Stat template (`stat_templates.fields`):

```json
[
  { "key": "hp_max", "label": "HP max", "type": "number", "role": "hp" },
  { "key": "ac", "label": "AC", "type": "number" },
  { "key": "init", "label": "Initiative", "type": "modifier", "role": "initiative" },
  { "key": "str", "label": "STR", "type": "number", "group": "Abilities" }
]
```

`role` tells Map Mode which field to use for HP and initiative. Allowed types: `number`, `modifier`, `text`, `dice`, `bool`.

Game system file (`*.taleward-system.json`), format version 2:

```json
{
  "format": "taleward-system",
  "formatVersion": 2,
  "id": "dnd5e",
  "name": "D&D 5e",
  "version": "1.0.0",
  "author": "Taleward",
  "license": "CC-BY-4.0",
  "conditions": [ { "key": "poisoned", "label": "Poisoned", "color": "magenta" } ],
  "fields": [ /* same shape as stat_templates.fields */ ]
}
```

- Built-in presets live in `src-tauri/systems/` in this format and are embedded in the core.
- Creating a campaign copies the chosen system into `stat_templates`, so a campaign never depends on an external file.
- Imported and user-edited systems live in an app-wide **system library** in the OS app-data folder, written only by the core. A campaign keeps its own copy of the system it uses, so editing or removing a library system never changes an existing campaign; switching to a newer version is an explicit switch.
- Import validates `format`, `formatVersion` and every field; unknown future versions are rejected with a clear error. New parts (currency, rarities) bump `formatVersion`.
- Version 2 adds optional `conditions` (key, label, swatch color); version 1 files still import.
- Files contain field labels only, never rules text from published books.

### 5.4 Undo/redo

Every write command in the core pushes its inverse onto an in-memory stack (at least 20 steps), cleared when the campaign closes. Text edits inside an editor use the editor's own undo, not this stack.

---

## 6. Architecture

### 6.1 Overview

```
┌──────────────────────── Tauri 2 desktop app ────────────────────────┐
│  GM Window (React)                Player Window (React)              │
│  sections, editor, Map Mode       map and shown images only          │
│            │ typed commands              ▲ events                    │
│            ▼                             │                           │
│  Rust core: SQLite (rusqlite), migrations, FTS5, assets, undo,       │
│  active map state, backup, import/export                             │
└────────────────────────────┬─────────────────────────────────────────┘
                             ▼
              campaign/  ├─ campaign.sqlite
                         ├─ assets/<sha256>.<ext>
                         └─ backups/
```

### 6.2 Rules

- **Only the core writes to disk.** The frontend runs no SQL and does not touch the file system.
- The frontend calls typed Tauri commands; TypeScript types are **generated** by `tauri-specta` into `src/bindings.ts` (never hand-written).
- Every data-changing command runs in a transaction and returns the updated entity.
- Core errors are a serialized enum, mapped to translated messages in the frontend.

### 6.3 Window sync

- Active map state (tokens, fog, visible pins, shown image) lives in the core.
- Every change emits a `map://changed` event with a delta; both windows update from it. The payload type is `MapChange`; undo and redo emit `Reloaded`.
- Fog travels as rectangles/strokes (deltas) in real time and is saved as a PNG with a debounce.
- The Player Window gets its own filtered `player://changed` event and its own capability file; fog travels as operation deltas and is saved as a PNG mask (long side ≤ 2048 px).

### 6.4 Images

- Import: SHA-256 hash, copy into `assets/`, dimensions read by the core.
- Thumbnails (e.g. 256 and 768 px) generated by the core with the `image` crate, in `assets/thumbs/`.
- The frontend loads images through Tauri's asset protocol, scoped to the campaign folder.
- Map images are cut into 2048 px WebP tiles under `assets/tiles/`, generated when the map is created (ADR 0015).

---

## 7. Stack

| Piece | Choice |
| --- | --- |
| Shell | Tauri 2, `tauri-plugin-dialog` (native folder picker) |
| Core | Rust: `rusqlite` (`bundled`, FTS5), `rusqlite_migration`, `serde`, `serde_json`, `uuid` (v7), `image`, `zip`, `thiserror` |
| Core ↔ UI contract | `tauri-specta` + `specta` |
| Frontend | React + TypeScript (strict) + Vite, SPA without SSR |
| Routing and data cache | TanStack Router, TanStack Query |
| UI state | Zustand |
| Components | Radix UI primitives + Tailwind CSS 4 |
| Drag and drop | dnd-kit |
| Long lists | `@tanstack/react-virtual` (lists over 200 cards) |
| Hashing | `sha2` (asset SHA-256, §6.4) |
| Editor | TipTap (ProseMirror) with the Mention extension |
| Map | PixiJS 8, `pixi-viewport` (no `@pixi/react`, see ADR 0015) |
| Icons | Lucide |
| Fonts | Cinzel, Cormorant Garamond, IBM Plex Mono (Fontsource, bundled) |
| i18n | Lingui |
| Tests | Vitest + Testing Library (v8 coverage); `cargo test` + `rstest`, `cargo-llvm-cov`; e2e with WebdriverIO + `tauri-driver` |
| Quality | ESLint, Prettier, `cargo clippy -D warnings`, `cargo fmt` |
| CI/CD | GitHub Actions + `tauri-action`, Tauri updater plugin |

Use the latest stable versions and check APIs against the official docs.

---

## 8. Repository layout

```
/
├─ CLAUDE.md
├─ PROJECT.md
├─ .claude/agents/         # subagent definitions (implementer, researcher)
├─ docs/
│  ├─ decisions/           # short ADRs, one per decision
│  └─ mockups/             # approved mockups
├─ src-tauri/
│  ├─ src/
│  │  ├─ main.rs
│  │  ├─ commands/         # one module per area: entities, maps, assets, campaign
│  │  ├─ db/               # connection, migrations, queries
│  │  ├─ domain/           # types and validation of `data` per entity type
│  │  ├─ maps/             # active map state, events, fog
│  │  ├─ assets/           # import, hashing, thumbnails
│  │  ├─ backups/          # backup, restore, rotation
│  │  ├─ archive.rs        # campaign zip and content pack files
│  │  ├─ undo.rs
│  │  └─ error.rs
│  ├─ migrations/          # 0001_init.sql, …
│  └─ tests/
├─ src/
│  ├─ bindings.ts          # GENERATED by tauri-specta
│  ├─ app/                 # router, layout, providers
│  ├─ features/            # quests/, npcs/, factions/, places/, items/, spells/, journal/, notes/, rules/, idea/, map-mode/, settings/, help/
│  ├─ components/          # shared UI (Card, EntityModal, Folder, …)
│  ├─ editor/              # TipTap setup and mention node
│  ├─ player-window/       # Player Window entry point
│  ├─ styles/              # tokens and theme
│  └─ locales/             # Lingui catalogs
└─ e2e/
```

---

## 9. Visual style

A "night grimoire" look: near-black plum background, antique gold for headings and accents, saturated colors only for categories and actions. The reference product is a mood reference only, never copied pixel by pixel (see §11).

### 9.1 Tokens

```css
:root {
  --bg-top: #1a0a16;
  --bg-bottom: #1e0e12;
  --surface: #1a0e0a;
  --surface-inset: #160a12;
  --surface-modal: #0e0a06;
  --surface-deep: #060602;
  --border-subtle: #342920;
  --gold: #d0ab6c;
  --gold-light: #e7ce92;
  --gold-solid: #d6aa56;
  --text: #e8dcc4;
  --text-muted: #94826f;
  --active-bg: #261616;
  --danger: #e34640;
  --link-item: #d77d7f;      /* items, weapons, spells */
  --link-place: #3fa7a3;     /* places and maps */
  --link-npc: #9e8fe0;       /* NPCs */
  --link-quest: var(--cat-quest);       /* alias: mention chips for quests */
  --link-faction: var(--cat-faction);   /* alias: mention chips for factions */
  --link-journal: var(--cat-journal);   /* alias: mention chips for journal entries */
  --link-note: var(--cat-note);         /* alias: mention chips for notes */
  --link-rule: var(--cat-rule);         /* alias: mention chips for rules */
  --cat-npc: #788de0;
  --cat-quest: #94997b;
  --cat-place: #3fa7a3;
  --cat-spell: #c0508a;
  --cat-item: #b8706f;
  --cat-journal: #b8956a;
  --cat-faction: #7d9cc0;
  --cat-note: #b0a48c;
  --cat-rule: #74a88e;
  --quest-main: #e08a4f;
  --quest-side: #9fae7e;
  --quest-companion: #c78fc2;
  --rel-allied: var(--sec-gear);    /* alias: allied faction relation */
  --rel-hostile: var(--danger);     /* alias: hostile faction relation */
  --rel-neutral: var(--text-muted); /* alias: neutral faction relation */
  --ev-history: var(--cat-journal);   /* alias: historical calendar events */
  --ev-deadline: var(--danger);       /* alias: deadline calendar events */
  --ev-session: var(--cat-npc);       /* alias: session calendar events */
  --ev-other: var(--text-muted);      /* alias: other calendar events */
  --rarity-common: #a8a090;
  --rarity-uncommon: #63b98b;
  --rarity-rare: #4f9fd8;
  --rarity-very-rare: #c08be8;
  --rarity-legendary: #ec8a3c;
  --rarity-artifact: #ef7f9a;
  --act-duplicate: #9e78d2;
  --act-move: #d7a42c;
  --stat-hp-bg: #2e0a0a;
  --stat-ac-bg: #161a32;
  --stat-init-bg: #0a220e;
  --sec-attacks: #d94c4d;
  --sec-spells: #68a0e9;
  --sec-gear: #2fbc64;
  --font-display: 'Cinzel', serif;
  --font-body: 'Cormorant Garamond', 'EB Garamond', serif;
  --font-num: 'IBM Plex Mono', monospace;
}
```

These are starting values: shift the gold accent slightly (e.g. warmer) before the first public release.

### 9.2 Components

- **Layout**: header (date/weather left, campaign name center, open campaign and settings right), left sidebar, card area, floating gold `+` bottom right, footer with Trash.
- **Sidebar**: Cinzel small-caps items; active item has `--active-bg` background, 2 px gold left border, rounded corners.
- **Card**: `--surface` background, near-invisible 1 px border, 3 px left border colored by category, rounded image with a favorite star in a translucent circle, small small-caps actions with icons.
- **Modal sheet**: dark overlay, `--surface-modal` panel with a thin gold border, framed portrait with a soft glow, prev/next arrows at the screen edges.
- **Stat boxes**: tinted boxes (red, blue, green) with matching borders, small label, large value in `--font-num`.
- **Sheet sections**: `--surface-deep` background, 1 px border in the section color, header with icon and colored uppercase label.
- **Text links**: per-type color, dotted underline, entity thumbnail before the name.
- **Create forms**: three columns (fields, large image with Upload and Collection, description and extra boxes); solid gold Save button.
- **Map Mode**: more "tool" than "tome": neutral dark background, toolbar with solid colored buttons per tool, initiative panel on the right with green HP bars.

Intended improvements over the reference: denser cards, higher contrast for secondary text, table view, actions grouped in a menu when space is tight.

---

## 10. Roadmap

One milestone at a time. A milestone is done only when it is usable at the table and its tests pass.

| # | Milestone | Scope | Definition of done |
| --- | --- | --- | --- |
| 0 | Mockups | Dashboard, NPC sheet modal, Map Mode with initiative | Mockups approved in `docs/mockups/` |
| 1 | Skeleton | Tauri + React + Vite, core with migrations, `tauri-specta`, create/open campaign with game system selector (built-in Generic and D&D 5e), layout, theme, i18n | App starts, creates and reopens an empty campaign on all three OSes in CI |
| 2 | Generic entities | Cards, grid, nested folders, drag and drop, prev/next modal, Duplicate, Trash, image Collection, stat templates with game system file import/export; NPCs first, then Places, Items, Weapons/Spells, Notes, Rules | Full CRUD for every type, persistent ordering, restorable Trash |
| 3 | Editor and links | TipTap, `@` with type filter, quick view, "Referenced by", global FTS5 search | Renaming keeps links intact; search < 100 ms on 2,000 entities |
| 4 | Quests and factions | Categories, objectives, reward, XP, status, "continue", chain view; factions with roles and relations | 3-quest chain navigable; faction with 5 members and roles |
| 5 | Time | Configurable calendar, time and weather in the header, events, Journal list and timeline | Time advance works; timeline sorted correctly |
| 6 | Map Mode basics | Home with World Map, map folders, PixiJS, pan/zoom, square and hex grid, tokens, pins, map links, text areas, panel below the map | Smoothness requirement in §3.14 met |
| 7 | Combat | Initiative panel, sorting, turn and round, damage and healing, alignment, conditions, battle notes | A full encounter playable without leaving Map Mode |
| 8 | Fog and Player Window | Brush and rectangle, reveal/cover, synced second window, show image to players | Latency < 100 ms; nothing hidden is visible to players |
| 9 | Advanced items and Idea | Party chest, Trade, Scratchpad, Guided path with "Transfer" | "Transfer" creates correctly linked entities |
| 10 | Dashboard and gaps | Dashboard, undo/redo buttons and shortcuts, recent campaigns, rename, saved language, background, nested places, notes linked to places, world map place links, AA contrast | Every requirement of §3.2, §3.4, §3.7 and the covered part of §3.15 works |
| 11 | Data and polish | Rotating backups, zip and markdown export, zip and content pack import and export, shortcuts, built-in help, full Italian translation | Backup restore verified in an e2e test |

---

## 11. Legal and provenance constraints

- The project is inspired **functionally** by an existing commercial GM app. Do not use its name, logo, illustrations, background textures, icons or assets extracted from it, UI text, help text, or guided-path text.
- All text (labels, tips, suggestions, help) is written from scratch.
- Fonts: OFL-licensed only. Icons: Lucide (ISC).
- Map icons: game-icons.net (CC BY 3.0), attribution in `CREDITS.md`.
- Sample images: only our own or compatibly licensed, never taken from products for sale.
- Project license: AGPL-3.0-or-later (see `LICENSE`).

---

## 12. Open decisions

- Stat templates to ship beyond D&D 5e and Generic.
