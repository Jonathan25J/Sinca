const dbm                   = require('../databaseManagement');
const i18n                  = require('../../../utils/services/I18nService');
const serviceInputValidator = require('../../../utils/helpers/ServiceInputValidator');

/**
 * KeymappingService manages user-defined keymappings — named aliases that
 * map to a recipient's keypair UUID. This allows users to reference
 * recipients by a friendly name during encryption instead of raw UUIDs.
 */
class KeymappingService {

    /**
     * Create a new keymapping for a user.
     *
     * @param {string} userId - The Discord user snowflake ID.
     * @param {string} name - The alias name for the keymapping.
     * @param {string} keypairId - The recipient's keypair UUID.
     * @returns {Promise<string>} The UUID of the newly created keymapping.
     * @throws {Error} If a unique constraint violation occurs (duplicate name).
     */
    async createKeymapping(userId, name, keypairId) {
        serviceInputValidator.assertSnowflake(userId);
        serviceInputValidator.assertName(name);
        serviceInputValidator.assertUuid(keypairId, 'keypairId');
        return dbm.withClient(async (client) => {
            const rows = await dbm.executeQuery(
                client,
                `INSERT INTO keymapping (user_id, name, keypair_id)
                 VALUES ($1, $2, $3) RETURNING id`,
                [userId, name, keypairId],
            );
            return rows[0].id;
        });
    }

    /**
     * List all keymappings belonging to a user, ordered by name.
     *
     * @param {string} userId - The Discord user snowflake ID.
     * @returns {Promise<object[]>} Array of keymapping rows.
     */
    async listKeymappings(userId) {
        serviceInputValidator.assertSnowflake(userId);
        return dbm.withClient((client) =>
            dbm.executeQuery(
                client,
                `SELECT km.id, km.name, km.keypair_id, km.created_at
                 FROM keymapping km
                 WHERE km.user_id = $1
                 ORDER BY km.name ASC`,
                [userId],
            ),
        );
    }

    /**
     * Remove a keymapping by name for a user.
     *
     * @param {string} userId - The Discord user snowflake ID.
     * @param {string} name - The alias name of the keymapping to remove.
     * @returns {Promise<{ success: boolean, reason?: string }>}
     */
    async removeKeymapping(userId, name) {
        serviceInputValidator.assertSnowflake(userId);
        serviceInputValidator.assertName(name);
        return dbm.withClient(async (client) => {
            const rows = await dbm.executeQuery(
                client,
                'SELECT id FROM keymapping WHERE name = $1 AND user_id = $2',
                [name, userId],
            );
            if (!rows.length) return { success: false, reason: i18n.t('keymapping.service.notFound') };

            const usage = await dbm.executeQuery(
                client,
                'SELECT 1 FROM channelmapping WHERE receiver_keymapping_id = $1 LIMIT 1',
                [rows[0].id],
            );
            if (usage.length) {
                return { success: false, reason: i18n.t('keymapping.service.inUseByChannelMapping') };
            }

            await dbm.executeQuery(client, 'DELETE FROM keymapping WHERE id = $1', [rows[0].id]);
            return { success: true };
        });
    }

    /**
     * Look up a single keymapping by user and alias name.
     *
     * @param {string} userId - The Discord user snowflake ID.
     * @param {string} name - The alias name of the keymapping.
     * @returns {Promise<object|null>} The keymapping row, or null if not found.
     */
    async getKeymappingByName(userId, name) {
        serviceInputValidator.assertSnowflake(userId);
        serviceInputValidator.assertName(name);
        return dbm.withClient((client) =>
            dbm.executeQuery(
                client,
                'SELECT id, name, keypair_id FROM keymapping WHERE user_id = $1 AND name = $2',
                [userId, name],
            ).then(rows => rows[0] ?? null),
        );
    }

    /**
     * Rename a keymapping from one alias name to another.
     *
     * @param {string} userId - The Discord user snowflake ID.
     * @param {string} oldName - The current alias name of the keymapping.
     * @param {string} newName - The new alias name to assign.
     * @returns {Promise<{ success: boolean, reason?: string }>}
     */
    async renameKeymapping(userId, oldName, newName) {
        serviceInputValidator.assertSnowflake(userId);
        serviceInputValidator.assertName(oldName, 'oldName');
        serviceInputValidator.assertName(newName, 'newName');
        return dbm.withClient(async (client) => {
            const rows = await dbm.executeQuery(
                client,
                'SELECT id FROM keymapping WHERE name = $1 AND user_id = $2',
                [oldName, userId],
            );
            if (!rows.length) return { success: false, reason: i18n.t('keymapping.service.notFound') };
            try {
                await dbm.executeQuery(
                    client,
                    'UPDATE keymapping SET name = $1 WHERE id = $2',
                    [newName, rows[0].id],
                );
            } catch (err) {
                if (err.code === '23505') {
                    return { success: false, reason: i18n.t('keymapping.service.duplicateName', { name: newName }) };
                }
                throw err;
            }
            return { success: true };
        });
    }

}

const keymappingService = new KeymappingService();
module.exports = keymappingService;
