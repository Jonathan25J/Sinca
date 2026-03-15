-- Add share_id column to keypair.
-- Imported keypairs store the original keypair's UUID here, enabling holders of
-- an imported copy to decrypt messages that were encrypted to the original ID.
-- NULL for keypairs that have never been imported from a share.
ALTER TABLE keypair ADD COLUMN share_id UUID NULL;

