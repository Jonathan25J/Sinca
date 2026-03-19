-- Allow multiple channel mappings per channel, add a default flag, and add a name column.

ALTER TABLE channelmapping ADD COLUMN name VARCHAR(100) NOT NULL DEFAULT '';
ALTER TABLE channelmapping ADD COLUMN is_default BOOLEAN NOT NULL DEFAULT FALSE;

-- Mark all existing mappings as default (they were the only one per channel).
UPDATE channelmapping SET is_default = TRUE;

-- Drop the old one-per-channel unique constraint.
ALTER TABLE channelmapping DROP CONSTRAINT channelmapping_user_id_channel_id_key;

-- Each user's channel mapping names must be unique.
ALTER TABLE channelmapping ADD CONSTRAINT channelmapping_user_id_name_key UNIQUE (user_id, name);

-- Ensure at most one default per (user, channel) pair.
CREATE UNIQUE INDEX channelmapping_default_unique
    ON channelmapping (user_id, channel_id) WHERE is_default = TRUE;
