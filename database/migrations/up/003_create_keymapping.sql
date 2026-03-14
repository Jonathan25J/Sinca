CREATE TABLE keymapping (
    id         UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id    VARCHAR(20)  NOT NULL REFERENCES discord_user(id) ON DELETE CASCADE,
    name       VARCHAR(100) NOT NULL,
    keypair_id UUID         NOT NULL REFERENCES keypair(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, name)
);
