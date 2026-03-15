ALTER TABLE keypair
    ADD COLUMN is_shared          BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN share_password_hash TEXT;
