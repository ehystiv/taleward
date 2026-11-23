-- Map links (doors) are pins of kind 'link'; `icon` is a frontend icon slug for both kinds.
ALTER TABLE map_pins ADD COLUMN kind TEXT NOT NULL DEFAULT 'pin' CHECK (kind IN ('pin','link'));
ALTER TABLE map_pins ADD COLUMN icon TEXT;
