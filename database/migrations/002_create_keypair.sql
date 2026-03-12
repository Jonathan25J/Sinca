CREATE TABLE keypair (
    id          UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     VARCHAR(20)  NOT NULL REFERENCES discord_user(id) ON DELETE CASCADE,
    name        VARCHAR(100) NOT NULL,
    public_key  TEXT         NOT NULL,
    private_key_enc TEXT     NOT NULL,
    is_default  BOOLEAN      NOT NULL DEFAULT FALSE,
    is_daily    BOOLEAN      NOT NULL DEFAULT FALSE,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, name)
);
