const dbm = require('../databaseManagement');

/**
 * ChannelmappingService manages per-channel default keypair configurations.
 * A channel mapping stores the sender keypair and an optional receiver keypair
 * for a specific (user, channel) pair, allowing /message encrypt to work with
 * only a content argument when a mapping is present.
 */
class ChannelmappingService {

    /**
     * Create a channel mapping for a user and channel. Only one mapping is
     * allowed per (user_id, channel_id) pair.
     *
     * @param {string} userId - The Discord user snowflake ID.
     * @param {string} channelId - The Discord channel snowflake ID.
     * @param {string} senderKeypairId - UUID of the user's own keypair.
     * @param {string|null} receiverKeypairId - UUID of the recipient keypair, or null.
     * @param {string|null} receiverKeymappingId - UUID of the keymapping used to resolve the receiver, or null.
     * @returns {Promise<{ success: boolean, reason?: string, id?: string }>}
     */
    async createChannelMapping(userId, channelId, senderKeypairId, receiverKeypairId, receiverKeymappingId) {
        return dbm.withClient(async (client) => {
            try {
                const rows = await dbm.executeQuery(
                    client,
                    `INSERT INTO channelmapping (user_id, channel_id, sender_keypair_id, receiver_keypair_id, receiver_keymapping_id)
                     VALUES ($1, $2, $3, $4, $5) RETURNING id`,
                    [userId, channelId, senderKeypairId, receiverKeypairId ?? null, receiverKeymappingId ?? null],
                );
                return { success: true, id: rows[0].id };
            } catch (err) {
                if (err.code === '23505') {
                    return { success: false, reason: 'A channel mapping already exists for this channel. Use `/channelmapping edit` to update it.' };
                }
                throw err;
            }
        });
    }

    /**
     * Retrieve the channel mapping for a specific user and channel.
     *
     * @param {string} userId - The Discord user snowflake ID.
     * @param {string} channelId - The Discord channel snowflake ID.
     * @returns {Promise<object|null>} The channelmapping row, or null if not found.
     */
    async getChannelMapping(userId, channelId) {
        return dbm.withClient((client) =>
            dbm.executeQuery(
                client,
                `SELECT id, channel_id, sender_keypair_id, receiver_keypair_id, receiver_keymapping_id
                 FROM channelmapping WHERE user_id = $1 AND channel_id = $2`,
                [userId, channelId],
            ).then(rows => rows[0] ?? null),
        );
    }

    /**
     * List all channel mappings for a user, with keypair and keymapping names
     * resolved via JOINs for display purposes.
     *
     * @param {string} userId - The Discord user snowflake ID.
     * @returns {Promise<object[]>} Array of enriched channelmapping rows.
     */
    async listChannelMappings(userId) {
        return dbm.withClient((client) =>
            dbm.executeQuery(
                client,
                `SELECT cm.id,
                        cm.channel_id,
                        cm.sender_keypair_id,
                        sk.name  AS sender_keypair_name,
                        cm.receiver_keypair_id,
                        rk.name  AS receiver_keypair_name,
                        cm.receiver_keymapping_id,
                        km.name  AS receiver_keymapping_name
                 FROM channelmapping cm
                 JOIN keypair sk ON sk.id = cm.sender_keypair_id
                 LEFT JOIN keypair rk ON rk.id = cm.receiver_keypair_id
                 LEFT JOIN keymapping km ON km.id = cm.receiver_keymapping_id
                 WHERE cm.user_id = $1
                 ORDER BY cm.channel_id ASC`,
                [userId],
            ),
        );
    }

    /**
     * Remove the channel mapping for a specific user and channel.
     *
     * @param {string} userId - The Discord user snowflake ID.
     * @param {string} channelId - The Discord channel snowflake ID.
     * @returns {Promise<{ success: boolean, reason?: string }>}
     */
    async removeChannelMapping(userId, channelId) {
        return dbm.withClient(async (client) => {
            const rows = await dbm.executeQuery(
                client,
                'SELECT id FROM channelmapping WHERE user_id = $1 AND channel_id = $2',
                [userId, channelId],
            );
            if (!rows.length) return { success: false, reason: 'No channel mapping found for this channel.' };
            await dbm.executeQuery(client, 'DELETE FROM channelmapping WHERE id = $1', [rows[0].id]);
            return { success: true };
        });
    }

    /**
     * Edit an existing channel mapping. Pass `undefined` for fields that should
     * not change. Pass `null` for receiverData to clear the receiver keypair.
     *
     * @param {string} userId - The Discord user snowflake ID.
     * @param {string} channelId - The Discord channel snowflake ID.
     * @param {string|undefined} senderKeypairId - New sender keypair UUID, or undefined to leave unchanged.
     * @param {{ keypairId: string, keymappingId: string|null }|null|undefined} receiverData
     *   - Object to set receiver, null to clear, undefined to leave unchanged.
     * @returns {Promise<{ success: boolean, reason?: string }>}
     */
    async editChannelMapping(userId, channelId, senderKeypairId, receiverData) {
        return dbm.withClient(async (client) => {
            const existing = await dbm.executeQuery(
                client,
                'SELECT id FROM channelmapping WHERE user_id = $1 AND channel_id = $2',
                [userId, channelId],
            );
            if (!existing.length) return { success: false, reason: 'No channel mapping found for this channel.' };

            const setClauses = [];
            const params     = [];
            let   p          = 1;

            if (senderKeypairId !== undefined) {
                setClauses.push(`sender_keypair_id = $${p++}`);
                params.push(senderKeypairId);
            }

            if (receiverData === null) {
                setClauses.push(`receiver_keypair_id = $${p++}`, `receiver_keymapping_id = $${p++}`);
                params.push(null, null);
            } else if (receiverData !== undefined) {
                setClauses.push(`receiver_keypair_id = $${p++}`, `receiver_keymapping_id = $${p++}`);
                params.push(receiverData.keypairId, receiverData.keymappingId ?? null);
            }

            if (!setClauses.length) return { success: false, reason: 'Nothing to update.' };

            params.push(existing[0].id);
            await dbm.executeQuery(
                client,
                `UPDATE channelmapping SET ${setClauses.join(', ')} WHERE id = $${p}`,
                params,
            );
            return { success: true };
        });
    }

}

const channelmappingService = new ChannelmappingService();
module.exports = channelmappingService;
