ALTER TABLE keypair
    ADD COLUMN signing_public_key     TEXT NOT NULL DEFAULT '',
    ADD COLUMN signing_private_key_enc TEXT NOT NULL DEFAULT '';
