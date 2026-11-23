-- The imported file's own name; NULL for assets imported before this column existed.
ALTER TABLE assets ADD COLUMN original_name TEXT;
