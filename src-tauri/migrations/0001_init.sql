-- Full initial schema (PROJECT.md 5.2, ADR 0006).

CREATE TABLE campaign (
  id                  TEXT PRIMARY KEY,
  name                TEXT NOT NULL,
  locale              TEXT NOT NULL DEFAULT 'en',
  calendar            TEXT NOT NULL,       -- JSON: months, weekdays, epoch year
  game_time           TEXT NOT NULL,       -- JSON: { year, month, day, hour, minute }
  weather             TEXT,
  stat_template_id    TEXT,
  background_asset_id TEXT,
  created_at          TEXT NOT NULL,
  updated_at          TEXT NOT NULL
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
  fields TEXT NOT NULL                     -- JSON, see §5.3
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
  hidden           INTEGER NOT NULL DEFAULT 0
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

-- Keeps the external-content FTS index in sync with entities.
CREATE TRIGGER entities_fts_ai AFTER INSERT ON entities BEGIN
  INSERT INTO entities_fts(rowid, name, body_text) VALUES (new.rowid, new.name, new.body_text);
END;

CREATE TRIGGER entities_fts_ad AFTER DELETE ON entities BEGIN
  INSERT INTO entities_fts(entities_fts, rowid, name, body_text)
  VALUES ('delete', old.rowid, old.name, old.body_text);
END;

CREATE TRIGGER entities_fts_au AFTER UPDATE ON entities BEGIN
  INSERT INTO entities_fts(entities_fts, rowid, name, body_text)
  VALUES ('delete', old.rowid, old.name, old.body_text);
  INSERT INTO entities_fts(rowid, name, body_text) VALUES (new.rowid, new.name, new.body_text);
END;
