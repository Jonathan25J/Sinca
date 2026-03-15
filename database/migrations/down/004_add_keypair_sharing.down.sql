ALTER TABLE keypair
    DROP COLUMN IF EXISTS is_shared,
    DROP COLUMN IF EXISTS share_password_hash;
