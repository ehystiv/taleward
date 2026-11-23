-- Condition presets of the campaign's game system (JSON array, see PROJECT.md §5.3).
ALTER TABLE stat_templates ADD COLUMN conditions TEXT NOT NULL DEFAULT '[]';
