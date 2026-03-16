CREATE TABLE channelmapping (
    id                     UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id                VARCHAR(20) NOT NULL REFERENCES discord_user(id) ON DELETE CASCADE,
    channel_id             VARCHAR(20) NOT NULL,
    sender_keypair_id      UUID        NOT NULL REFERENCES keypair(id) ON DELETE CASCADE,
    receiver_keypair_id    UUID        REFERENCES keypair(id) ON DELETE SET NULL,
    receiver_keymapping_id UUID        REFERENCES keymapping(id) ON DELETE SET NULL,
    created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, channel_id)
);
