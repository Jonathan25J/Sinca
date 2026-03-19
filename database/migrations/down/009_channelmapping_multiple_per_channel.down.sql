DROP INDEX IF EXISTS channelmapping_default_unique;

ALTER TABLE channelmapping DROP CONSTRAINT IF EXISTS channelmapping_user_id_name_key;

-- Keep only the default mapping per (user, channel) to restore the unique constraint.
DELETE FROM channelmapping WHERE is_default = FALSE;

ALTER TABLE channelmapping DROP COLUMN name;
ALTER TABLE channelmapping DROP COLUMN is_default;

ALTER TABLE channelmapping ADD CONSTRAINT channelmapping_user_id_channel_id_key UNIQUE (user_id, channel_id);
