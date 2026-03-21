const dbm                   = require('../databaseManagement');
const i18n                  = require('../../../utils/services/I18nService');
const serviceInputValidator = require('../../../utils/helpers/ServiceInputValidator');

/**
 * ChannelmappingService manages per-channel keypair configurations.
 * A channel mapping stores the sender keypair and an optional receiver keypair
 * for a specific (user, channel) combination. Multiple mappings may exist per
 * channel; exactly one is marked as the default and used by /message encrypt
 * when no explicit mapping is specified.
 */
class ChannelmappingService {

    /**
     * Create a channel mapping for a user and channel. The first mapping
     * created for a (user, channel) pair is automatically set as default.
     *
     * @param {string} userId - The Discord user snowflake ID.
     * @param {string} name - User-chosen name for this channel mapping.
     * @param {string} channelId - The Discord channel snowflake ID.
     * @param {string} senderKeypairId - UUID of the user's own keypair.
     * @param {string|null} receiverKeypairId - UUID of the recipient keypair, or null.
     * @param {string|null} receiverKeymappingId - UUID of the keymapping used to resolve the receiver, or null.
     * @returns {Promise<{ success: boolean, reason?: string, id?: string, isDefault?: boolean }>}
     */
    async createChannelMapping(userId, name, channelId, senderKeypairId, receiverKeypairId, receiverKeymappingId) {
        serviceInputValidator.assertSnowflake(userId);
        serviceInputValidator.assertName(name);
        serviceInputValidator.assertSnowflake(channelId, 'channelId');
        serviceInputValidator.assertUuid(senderKeypairId, 'senderKeypairId');
        if (receiverKeypairId) serviceInputValidator.assertUuid(receiverKeypairId, 'receiverKeypairId');
        if (receiverKeymappingId) serviceInputValidator.assertUuid(receiverKeymappingId, 'receiverKeymappingId');
        return dbm.withTransaction(async (client) => {
            const existing = await dbm.executeQuery(
                client,
                'SELECT id FROM channelmapping WHERE user_id = $1 AND channel_id = $2 LIMIT 1',
                [userId, channelId],
            );
            const isDefault = existing.length === 0;

            try {
                const rows = await dbm.executeQuery(
                    client,
                    `INSERT INTO channelmapping (user_id, name, channel_id, sender_keypair_id, receiver_keypair_id, receiver_keymapping_id, is_default)
                     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
                    [userId, name, channelId, senderKeypairId, receiverKeypairId ?? null, receiverKeymappingId ?? null, isDefault],
                );
                return { success: true, id: rows[0].id, isDefault };
            } catch (err) {
                if (err.code === '23505') {
                    return { success: false, reason: i18n.t('channelmapping.service.duplicateName', { name }) };
                }
                throw err;
            }
        });
    }

    /**
     * Retrieve the default channel mapping for a specific user and channel.
     *
     * @param {string} userId - The Discord user snowflake ID.
     * @param {string} channelId - The Discord channel snowflake ID.
     * @returns {Promise<object|null>} The channelmapping row, or null if not found.
     */
    async getChannelMapping(userId, channelId) {
        serviceInputValidator.assertSnowflake(userId);
        serviceInputValidator.assertSnowflake(channelId, 'channelId');
        return dbm.withClient((client) =>
            dbm.executeQuery(
                client,
                `SELECT id, channel_id, sender_keypair_id, receiver_keypair_id, receiver_keymapping_id, is_default
                 FROM channelmapping WHERE user_id = $1 AND channel_id = $2 AND is_default = TRUE`,
                [userId, channelId],
            ).then(rows => rows[0] ?? null),
        );
    }

    /**
     * Retrieve a specific channel mapping by name, verifying ownership.
     *
     * @param {string} userId - The Discord user snowflake ID.
     * @param {string} name - Name of the channel mapping.
     * @returns {Promise<object|null>} The channelmapping row, or null if not found.
     */
    async getChannelMappingByName(userId, name) {
        serviceInputValidator.assertSnowflake(userId);
        serviceInputValidator.assertName(name);
        return dbm.withClient((client) =>
            dbm.executeQuery(
                client,
                `SELECT id, name, channel_id, sender_keypair_id, receiver_keypair_id, receiver_keymapping_id, is_default
                 FROM channelmapping WHERE user_id = $1 AND name = $2`,
                [userId, name],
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
        serviceInputValidator.assertSnowflake(userId);
        return dbm.withClient((client) =>
            dbm.executeQuery(
                client,
                `SELECT cm.id,
                        cm.channel_id,
                        cm.name,
                        cm.is_default,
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
                 ORDER BY cm.channel_id ASC, cm.is_default DESC, cm.created_at ASC`,
                [userId],
            ),
        );
    }

    /**
     * Remove a channel mapping by name. If the removed mapping was the
     * default, the oldest remaining mapping for the same channel is promoted.
     *
     * @param {string} userId - The Discord user snowflake ID.
     * @param {string} name - Name of the channel mapping to remove.
     * @returns {Promise<{ success: boolean, reason?: string }>}
     */
    async removeChannelMapping(userId, name) {
        serviceInputValidator.assertSnowflake(userId);
        serviceInputValidator.assertName(name);
        return dbm.withTransaction(async (client) => {
            const rows = await dbm.executeQuery(
                client,
                'SELECT id, channel_id, is_default FROM channelmapping WHERE user_id = $1 AND name = $2',
                [userId, name],
            );
            if (!rows.length) return { success: false, reason: i18n.t('common.errors.channelmappingNotFoundByName', { name }) };

            const mapping = rows[0];
            await dbm.executeQuery(client, 'DELETE FROM channelmapping WHERE id = $1', [mapping.id]);

            if (mapping.is_default) {
                await dbm.executeQuery(
                    client,
                    `UPDATE channelmapping SET is_default = TRUE
                     WHERE id = (
                         SELECT id FROM channelmapping
                         WHERE user_id = $1 AND channel_id = $2
                         ORDER BY created_at ASC LIMIT 1
                     )`,
                    [userId, mapping.channel_id],
                );
            }
            return { success: true };
        });
    }

    /**
     * Edit an existing channel mapping identified by name. Pass `undefined`
     * for fields that should not change. Pass `null` for receiverData to clear
     * the receiver keypair. Setting `isDefault` to true promotes this mapping
     * and demotes the previous default for the same channel.
     *
     * @param {string} userId - The Discord user snowflake ID.
     * @param {string} name - Name of the channel mapping to edit.
     * @param {string|null} newName - New name for the mapping, or null to leave unchanged.
     * @param {string|undefined} senderKeypairId - New sender keypair UUID, or undefined to leave unchanged.
     * @param {{ keypairId: string, keymappingId: string|null }|null|undefined} receiverData
     *   - Object to set receiver, null to clear, undefined to leave unchanged.
     * @param {boolean|undefined} isDefault - Set to true to make this mapping the default. Cannot be set to false.
     * @returns {Promise<{ success: boolean, reason?: string }>}
     */
    async editChannelMapping(userId, name, newName, senderKeypairId, receiverData, isDefault) {
        serviceInputValidator.assertSnowflake(userId);
        serviceInputValidator.assertName(name);
        if (newName !== null) serviceInputValidator.assertName(newName, 'newName');
        if (senderKeypairId !== undefined) serviceInputValidator.assertUuid(senderKeypairId, 'senderKeypairId');
        if (receiverData !== null && receiverData !== undefined) serviceInputValidator.assertUuid(receiverData.keypairId, 'receiverData.keypairId');
        return dbm.withTransaction(async (client) => {
            const existing = await dbm.executeQuery(
                client,
                'SELECT id, channel_id, is_default FROM channelmapping WHERE user_id = $1 AND name = $2',
                [userId, name],
            );
            if (!existing.length) return { success: false, reason: i18n.t('common.errors.channelmappingNotFoundByName', { name }) };

            const setClauses = [];
            const params     = [];
            let   p          = 1;

            if (newName !== null) {
                setClauses.push(`name = $${p++}`);
                params.push(newName);
            }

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

            if (isDefault === true && !existing[0].is_default) {
                await dbm.executeQuery(
                    client,
                    'UPDATE channelmapping SET is_default = FALSE WHERE user_id = $1 AND channel_id = $2 AND id != $3',
                    [userId, existing[0].channel_id, existing[0].id],
                );
                setClauses.push(`is_default = $${p++}`);
                params.push(true);
            }

            if (!setClauses.length) return { success: false, reason: i18n.t('channelmapping.service.nothingToUpdate') };

            params.push(existing[0].id);
            try {
                await dbm.executeQuery(
                    client,
                    `UPDATE channelmapping SET ${setClauses.join(', ')} WHERE id = $${p}`,
                    params,
                );
            } catch (err) {
                if (err.code === '23505') {
                    return { success: false, reason: i18n.t('channelmapping.service.duplicateName', { name: newName }) };
                }
                throw err;
            }
            return { success: true };
        });
    }

}

const channelmappingService = new ChannelmappingService();
module.exports = channelmappingService;
