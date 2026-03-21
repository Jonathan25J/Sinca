const dbm                   = require('../databaseManagement');
const cryptoService         = require('../../../utils/services/CryptoService');
const passwordService       = require('./passwordService');
const userService           = require('./userService');
const logger                = require('../../../logger');
const constantProvisioning  = require('../../../utils/provisioning/ConstantProvisioning');
const i18n                  = require('../../../utils/services/I18nService');
const serviceInputValidator = require('../../../utils/helpers/ServiceInputValidator');

class KeypairService {

    /**
     * Create the permanent default keypair for a user if it does not exist.
     *
     * @param {import('pg').PoolClient} client - Active database client.
     * @param {string} userId - The Discord user snowflake ID.
     * @returns {Promise<void>}
     */
    async _provisionDefaultKeypair(client, userId) {
        const rows = await dbm.executeQuery(
            client,
            'SELECT id FROM keypair WHERE user_id = $1 AND is_default = TRUE',
            [userId],
        );
        if (rows.length) return;
        const kp = cryptoService.generateKeypair();
        await dbm.executeQuery(
            client,
            `INSERT INTO keypair (user_id, name, public_key, private_key_enc, signing_public_key, signing_private_key_enc, is_default)
             VALUES ($1, 'default', $2, $3, $4, $5, TRUE)`,
            [userId, kp.publicKey, kp.privateKeyEnc, kp.signingPublicKey, kp.signingPrivateKeyEnc],
        );
        logger.debug(`Created default keypair for user ${userId}`);
    }

    /**
     * Create or rotate the daily keypair. If the existing daily keypair was
     * created on a previous calendar day, its key material is replaced.
     *
     * @param {import('pg').PoolClient} client - Active database client.
     * @param {string} userId - The Discord user snowflake ID.
     * @returns {Promise<void>}
     */
    async _rotateDailyKeypair(client, userId) {
        const rows = await dbm.executeQuery(
            client,
            'SELECT id, created_at FROM keypair WHERE user_id = $1 AND is_daily = TRUE',
            [userId],
        );
        if (!rows.length) {
            const kp = cryptoService.generateKeypair();
            await dbm.executeQuery(
                client,
                `INSERT INTO keypair (user_id, name, public_key, private_key_enc, signing_public_key, signing_private_key_enc, is_daily)
                 VALUES ($1, 'daily', $2, $3, $4, $5, TRUE)`,
                [userId, kp.publicKey, kp.privateKeyEnc, kp.signingPublicKey, kp.signingPrivateKeyEnc],
            );
            logger.debug(`Created daily keypair for user ${userId}`);
            return;
        }
        const [existing] = rows;
        const isStale = new Date(existing.created_at).toDateString() !== new Date().toDateString();
        if (isStale) {
            const kp = cryptoService.generateKeypair();
            await dbm.executeQuery(
                client,
                `UPDATE keypair SET public_key = $1, private_key_enc = $2, signing_public_key = $3, signing_private_key_enc = $4, created_at = NOW()
                 WHERE id = $5`,
                [kp.publicKey, kp.privateKeyEnc, kp.signingPublicKey, kp.signingPrivateKeyEnc, existing.id],
            );
            logger.info(`Rotated daily keypair for user ${userId}`);
        }
    }

    /**
     * Idempotently provision the user's system keypairs (default + daily) inside
     * a single transaction. Called once per user per day by the provisioning
     * middleware.
     *
     * @param {string} userId - The Discord user snowflake ID.
     * @returns {Promise<void>}
     */
    async provisionUserKeypairs(userId) {
        serviceInputValidator.assertSnowflake(userId);
        await dbm.withTransaction(async (client) => {
            await userService.createUser(userId);
            await this._provisionDefaultKeypair(client, userId);
            await this._rotateDailyKeypair(client, userId);
        });
    }

    // -------------------------------------------------------------------------
    // Shared internal helpers
    // -------------------------------------------------------------------------

    /**
     * Look up a keypair row by name or ID for a given user.
     *
     * @param {import('pg').PoolClient} client - Active database client.
     * @param {string} userId - The Discord user snowflake ID.
     * @param {{ name?: string, id?: string }} selector - Exactly one must be set.
     * @returns {Promise<{ id: string, is_default: boolean, is_daily: boolean }|null>}
     */
    async _findUserKeypair(client, userId, { name, id }) {
        const rows = await dbm.executeQuery(
            client,
            id
                ? 'SELECT id, is_default, is_daily FROM keypair WHERE id = $1 AND user_id = $2'
                : 'SELECT id, is_default, is_daily FROM keypair WHERE name = $1 AND user_id = $2',
            id ? [id, userId] : [name, userId],
        );
        return rows[0] ?? null;
    }

    /**
     * Find a keypair and verify it is neither the default nor the daily keypair.
     * Returns a success result with the keypair row, or a failure result with a
     * human-readable reason.
     *
     * @param {import('pg').PoolClient} client - Active database client.
     * @param {string} userId - The Discord user snowflake ID.
     * @param {{ name?: string, id?: string }} selector - Exactly one must be set.
     * @param {string} action - Past-tense verb for the error message (e.g. 'removed').
     * @returns {Promise<{ success: true, keypair: object }|{ success: false, reason: string }>}
     */
    async _guardMutableKeypair(client, userId, { name, id }, action) {
        const kp = await this._findUserKeypair(client, userId, { name, id });
        if (!kp)           return { success: false, reason: i18n.t('keypair.service.notFound') };
        if (kp.is_default) return { success: false, reason: i18n.t('keypair.service.defaultCannotBe', { action }) };
        if (kp.is_daily)   return { success: false, reason: i18n.t('keypair.service.dailyCannotBe', { action }) };
        return { success: true, keypair: kp };
    }

    // -------------------------------------------------------------------------
    // CRUD
    // -------------------------------------------------------------------------

    /**
     * Create a new named keypair for a user. Reserved names are rejected.
     *
     * @param {string} userId - The Discord user snowflake ID.
     * @param {string} name - The user-chosen name for the keypair.
     * @returns {Promise<string>} The UUID of the newly created keypair.
     * @throws {Error} If the name is reserved or a DB unique constraint fires.
     */
    async createKeypair(userId, name) {
        serviceInputValidator.assertSnowflake(userId);
        serviceInputValidator.assertName(name);
        if (constantProvisioning.RESERVED_NAMES.has(name.toLowerCase())) {
            const error = new Error(i18n.t('keypair.service.reservedName', { name }));
            error.code = 'RESERVED_NAME';
            throw error;
        }
        const kp = cryptoService.generateKeypair();
        return dbm.withClient(async (client) => {
            const rows = await dbm.executeQuery(
                client,
                `INSERT INTO keypair (user_id, name, public_key, private_key_enc, signing_public_key, signing_private_key_enc)
                 VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
                [userId, name, kp.publicKey, kp.privateKeyEnc, kp.signingPublicKey, kp.signingPrivateKeyEnc],
            );
            return rows[0].id;
        });
    }

    /**
     * List all keypairs belonging to a user, ordered by type then name.
     *
     * @param {string} userId - The Discord user snowflake ID.
     * @returns {Promise<object[]>} Array of keypair rows.
     */
    async listKeypairs(userId) {
        serviceInputValidator.assertSnowflake(userId);
        return dbm.withClient((client) =>
            dbm.executeQuery(
                client,
                `SELECT id, name, is_default, is_daily, is_shared, created_at
                 FROM keypair
                 WHERE user_id = $1
                 ORDER BY is_default DESC, is_daily DESC, name ASC`,
                [userId],
            ),
        );
    }

    /**
     * Remove a keypair identified by name or id. Default and daily keypairs
     * cannot be removed.
     *
     * @param {string} userId - The Discord user snowflake ID.
     * @param {{ name?: string, id?: string }} selector - One of name or id.
     * @returns {Promise<{ success: boolean, reason?: string }>}
     */
    async removeKeypair(userId, { name, id }) {
        serviceInputValidator.assertSnowflake(userId);
        if (id) serviceInputValidator.assertUuid(id, 'id');
        return dbm.withClient(async (client) => {
            const mutabilityCheck = await this._guardMutableKeypair(client, userId, { name, id }, 'removed');
            if (!mutabilityCheck.success) return mutabilityCheck;
            await dbm.executeQuery(client, 'DELETE FROM keypair WHERE id = $1', [mutabilityCheck.keypair.id]);
            return { success: true };
        });
    }

    /**
     * Look up a keypair by its owner and name, returning the full row needed
     * for encryption/decryption (includes the encrypted private key).
     *
     * @param {string} userId - The Discord user snowflake ID.
     * @param {string} name - The keypair name.
     * @returns {Promise<object|null>} The keypair row, or null if not found.
     */
    async getKeypairByName(userId, name) {
        serviceInputValidator.assertSnowflake(userId);
        serviceInputValidator.assertName(name);
        return dbm.withClient((client) =>
            dbm.executeQuery(
                client,
                'SELECT id, name, public_key, private_key_enc, signing_public_key, signing_private_key_enc, share_id FROM keypair WHERE user_id = $1 AND name = $2',
                [userId, name],
            ).then(rows => rows[0] ?? null),
        );
    }

    /**
     * Looks up any single keypair row by its UUID.
     *
     * @param {string} id - The keypair UUID to look up.
     * @returns {Promise<object|null>}
     */
    async getKeypairById(id) {
        serviceInputValidator.assertUuid(id, 'id');
        return dbm.withClient((client) =>
            dbm.executeQuery(
                client,
                'SELECT id, name, user_id, public_key, private_key_enc, signing_public_key, signing_private_key_enc, share_id FROM keypair WHERE id = $1 LIMIT 1',
                [id],
            ).then(rows => rows[0] ?? null),
        );
    }

    /**
     * Renames a keypair identified by name or id.
     * Default and daily keypairs cannot be renamed. The new name must not already
     * exist for this user (DB unique constraint will catch duplicates).
     *
     * @param {string} userId           - The Discord user ID of the owner.
     * @param {{ name?: string, id?: string }} selector - One of name or id.
     * @param {string} newName          - The new name to assign.
     * @returns {Promise<{success: boolean, reason?: string}>}
     */
    async renameKeypair(userId, { name, id }, newName) {
        serviceInputValidator.assertSnowflake(userId);
        if (id) serviceInputValidator.assertUuid(id, 'id');
        serviceInputValidator.assertName(newName, 'newName');
        if (constantProvisioning.RESERVED_NAMES.has(newName.toLowerCase())) {
            return { success: false, reason: i18n.t('keypair.service.reservedName', { name: newName }) };
        }
        return dbm.withClient(async (client) => {
            const mutabilityCheck = await this._guardMutableKeypair(client, userId, { name, id }, 'renamed');
            if (!mutabilityCheck.success) return mutabilityCheck;
            try {
                await dbm.executeQuery(
                    client,
                    'UPDATE keypair SET name = $1 WHERE id = $2',
                    [newName, mutabilityCheck.keypair.id],
                );
            } catch (err) {
                if (err.code === '23505') {
                    return { success: false, reason: i18n.t('keypair.service.duplicateName', { name: newName }) };
                }
                throw err;
            }
            return { success: true };
        });
    }

    // -------------------------------------------------------------------------
    // Sharing
    // -------------------------------------------------------------------------

    /**
     * Mark a keypair as shared and store a password hash so others can import it.
     * Default and daily keypairs cannot be shared.
     *
     * @param {string} userId - The Discord user snowflake ID.
     * @param {{ name?: string, id?: string }} selector - One of name or id.
     * @param {string} password - The share password (will be hashed before storage).
     * @returns {Promise<{ success: boolean, reason?: string, id?: string }>}
     */
    async shareKeypair(userId, { name, id }, password) {
        serviceInputValidator.assertSnowflake(userId);
        if (id) serviceInputValidator.assertUuid(id, 'id');
        const passwordHash = passwordService.hashPassword(password);
        return dbm.withClient(async (client) => {
            const mutabilityCheck = await this._guardMutableKeypair(client, userId, { name, id }, 'shared');
            if (!mutabilityCheck.success) return mutabilityCheck;
            await dbm.executeQuery(
                client,
                'UPDATE keypair SET is_shared = TRUE, share_password_hash = $1 WHERE id = $2',
                [passwordHash, mutabilityCheck.keypair.id],
            );
            return { success: true, id: mutabilityCheck.keypair.id };
        });
    }

    /**
     * Revoke sharing for a keypair — clears the shared flag and stored
     * password hash.
     *
     * @param {string} userId - The Discord user snowflake ID.
     * @param {{ name?: string, id?: string }} selector - One of name or id.
     * @returns {Promise<{ success: boolean, reason?: string }>}
     */
    async stopShareKeypair(userId, { name, id }) {
        serviceInputValidator.assertSnowflake(userId);
        if (id) serviceInputValidator.assertUuid(id, 'id');
        return dbm.withClient(async (client) => {
            const kp = await this._findUserKeypair(client, userId, { name, id });
            if (!kp) return { success: false, reason: i18n.t('keypair.service.notFound') };
            await dbm.executeQuery(
                client,
                'UPDATE keypair SET is_shared = FALSE, share_password_hash = NULL WHERE id = $1',
                [kp.id],
            );
            return { success: true };
        });
    }

    /**
     * Import (duplicate) a shared keypair under the importing user's account.
     * Verifies the password, then inserts a new row with a fresh UUID and stores
     * the original keypair's ID in `share_id` so the importer can decrypt
     * messages that were encrypted to the original ID.
     *
     * @param {string} importingUserId - Discord ID of the importing user.
     * @param {string} keypairId - UUID of the shared keypair to import.
     * @param {string} password - Password to verify against the share hash.
     * @param {string|null} customName - Optional custom name for the imported keypair.
     * @returns {Promise<{ success: boolean, reason?: string, id?: string, name?: string }>}
     */
    async importKeypair(importingUserId, keypairId, password, customName) {
        serviceInputValidator.assertSnowflake(importingUserId, 'importingUserId');
        serviceInputValidator.assertUuid(keypairId, 'keypairId');
        if (customName !== null) serviceInputValidator.assertName(customName, 'customName');
        return dbm.withClient(async (client) => {
            const rows = await dbm.executeQuery(
                client,
                `SELECT id, user_id, name, public_key, private_key_enc, signing_public_key, signing_private_key_enc, share_password_hash
                 FROM keypair WHERE id = $1 AND is_shared = TRUE`,
                [keypairId],
            );
            if (!rows.length) return { success: false, reason: i18n.t('keypair.service.notFoundOrNotShared') };
            const kp = rows[0];
            if (kp.user_id === importingUserId) {
                return { success: false, reason: i18n.t('keypair.service.cannotImportOwn') };
            }
            if (!passwordService.verifyPassword(password, kp.share_password_hash)) {
                return { success: false, reason: i18n.t('keypair.service.incorrectPassword') };
            }
            const importName = customName ?? `imported-${keypairId.slice(0, 8)}`;
            try {
                const newRows = await dbm.executeQuery(
                    client,
                    `INSERT INTO keypair (user_id, name, public_key, private_key_enc, signing_public_key, signing_private_key_enc, share_id)
                     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
                    [importingUserId, importName, kp.public_key, kp.private_key_enc, kp.signing_public_key, kp.signing_private_key_enc, keypairId],
                );
                return { success: true, id: newRows[0].id, name: importName };
            } catch (err) {
                if (err.code === '23505') {
                    return { success: false, reason: i18n.t('keypair.service.importNameConflict', { name: importName }) };
                }
                throw err;
            }
        });
    }

    /**
     * Retrieve a keypair row (including encrypted private key) for export.
     * Only returns keypairs owned by the requesting user.
     *
     * @param {string} userId - The Discord user snowflake ID.
     * @param {{ name?: string, id?: string }} selector - One of name or id.
     * @returns {Promise<object|null>} The keypair row, or null if not found.
     */
    async exportKeypair(userId, { name, id }) {
        serviceInputValidator.assertSnowflake(userId);
        if (id) serviceInputValidator.assertUuid(id, 'id');
        return dbm.withClient((client) =>
            dbm.executeQuery(
                client,
                id
                    ? 'SELECT id, name, public_key, private_key_enc, signing_public_key, signing_private_key_enc FROM keypair WHERE id = $1 AND user_id = $2'
                    : 'SELECT id, name, public_key, private_key_enc, signing_public_key, signing_private_key_enc FROM keypair WHERE name = $1 AND user_id = $2',
                id ? [id, userId] : [name, userId],
            ).then(rows => rows[0] ?? null),
        );
    }

    /**
     * Find the user's keypair that can decrypt a message given its sender and
     * recipient keypair IDs. Handles direct matches, imported-copy matches
     * (via share_id), and inverse-import matches. Returns the keypair row with
     * an added `is_recipient` boolean indicating which wrapped key to use.
     *
     * @param {string} userId - The Discord user snowflake ID.
     * @param {string} senderKpId - The sender keypair UUID from the payload.
     * @param {string} recipientKpId - The recipient keypair UUID from the payload.
     * @returns {Promise<object|null>} Matching keypair row with `is_recipient`, or null.
     */
    async findKeypairForPayload(userId, senderKpId, recipientKpId) {
        serviceInputValidator.assertSnowflake(userId);
        serviceInputValidator.assertUuid(senderKpId, 'senderKpId');
        serviceInputValidator.assertUuid(recipientKpId, 'recipientKpId');
        return dbm.withClient((client) =>
            dbm.executeQuery(
                client,
                `SELECT k.id, k.name, k.private_key_enc, k.share_id,
                        (k.id = $3
                         OR (k.share_id IS NOT NULL AND k.share_id = $3)
                         OR EXISTS (SELECT 1 FROM keypair rk WHERE rk.id = $3 AND rk.share_id = k.id)
                        ) AS is_recipient
                 FROM keypair k
                 WHERE k.user_id = $1
                   AND (
                         k.id IN ($2, $3)
                         OR (k.share_id IS NOT NULL AND k.share_id IN ($2, $3))
                         OR EXISTS (SELECT 1 FROM keypair pk WHERE pk.id IN ($2, $3) AND pk.share_id = k.id)
                       )
                 LIMIT 1`,
                [userId, senderKpId, recipientKpId],
            ).then(rows => rows[0] ?? null),
        );
    }

}

const keypairService = new KeypairService();
module.exports = keypairService;