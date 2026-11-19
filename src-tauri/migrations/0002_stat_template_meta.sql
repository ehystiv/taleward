-- A campaign's copy of its game system keeps the file's identity, so it can be shown and compared.
ALTER TABLE stat_templates ADD COLUMN system_id TEXT NOT NULL DEFAULT '';
ALTER TABLE stat_templates ADD COLUMN version   TEXT NOT NULL DEFAULT '';
ALTER TABLE stat_templates ADD COLUMN author    TEXT NOT NULL DEFAULT '';
ALTER TABLE stat_templates ADD COLUMN license   TEXT NOT NULL DEFAULT '';
