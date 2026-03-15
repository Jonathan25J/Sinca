const dbm             = require('../databaseManagement');
const cryptoUtil      = require('../../../utils/crypto');
const passwordService = require('./passwordService');
const logger          = require('../../../logger');
const constants       = require('../../../utils/constants');

class KeypairService {

    async _upsertUser(client, userId) {
        await dbm.executeQuery(
            client,
            'INSERT INTO discord_user (id) VALUES ($1) ON CONFLICT (id) DO NOTHING',
            [userId],
        );
    }

    async _provisionDefaultKeypair(client, userId) {
        const rows = await dbm.executeQuery(
            client,
            'SELECT id FROM keypair WHERE user_id = $1 AND is_default = TRUE',
            [userId],
        );
        if (rows.length) return;
        const kp = cryptoUtil.generateKeypair();
        await dbm.executeQuery(
            client,
            `INSERT INTO keypair (user_id, name, public_key, private_key_enc, is_default)
             VALUES ($1, 'default', $2, $3, TRUE)`,
            [userId, kp.publicKey, kp.privateKeyEnc],
        );
        logger.debug(`Created default keypair for user ${userId}`);
    }

    async _rotateDailyKeypair(client, userId) {
        const rows = await dbm.executeQuery(
            client,
            'SELECT id, created_at FROM keypair WHERE user_id = $1 AND is_daily = TRUE',
            [userId],
        );
        if (!rows.length) {
            const kp = cryptoUtil.generateKeypair();
            await dbm.executeQuery(
                client,
                `INSERT INTO keypair (user_id, name, public_key, private_key_enc, is_daily)
                 VALUES ($1, 'daily', $2, $3, TRUE)`,
                [userId, kp.publicKey, kp.privateKeyEnc],
            );
            logger.debug(`Created daily keypair for user ${userId}`);
            return;
        }
        const [existing] = rows;
        const isStale = new Date(existing.created_at).toDateString() !== new Date().toDateString();
        if (isStale) {
            const kp = cryptoUtil.generateKeypair();
            await dbm.executeQuery(
                client,
                `UPDATE keypair SET public_key = $1, private_key_enc = $2, created_at = NOW()
                 WHERE id = $3`,
                [kp.publicKey, kp.privateKeyEnc, existing.id],
            );
            logger.info(`Rotated daily keypair for user ${userId}`);
        }
    }

    async provisionUserKeypairs(userId) {
        await dbm.withTransaction(async (client) => {
            await this._upsertUser(client, userId);
            await this._provisionDefaultKeypair(client, userId);
            await this._rotateDailyKeypair(client, userId);
        });
    }

    async createKeypair(userId, name) {
        if (constants.RESERVED_NAMES.has(name.toLowerCase())) {
            throw new Error(`"${name}" is a reserved keypair name.`);
        }
        const kp = cryptoUtil.generateKeypair();
        return dbm.withClient(async (client) => {
            const rows = await dbm.executeQuery(
                client,
                `INSERT INTO keypair (user_id, name, public_key, private_key_enc)
                 VALUES ($1, $2, $3, $4) RETURNING id`,
                [userId, name, kp.publicKey, kp.privateKeyEnc],
            );
            return rows[0].id;
        });
    }

    async listKeypairs(userId) {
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

    async removeKeypair(userId, { name, id }) {
        return dbm.withClient(async (client) => {
            const rows = await dbm.executeQuery(
                client,
                id
                    ? 'SELECT id, is_default, is_daily FROM keypair WHERE id = $1 AND user_id = $2'
                    : 'SELECT id, is_default, is_daily FROM keypair WHERE name = $1 AND user_id = $2',
                id ? [id, userId] : [name, userId],
            );
            if (!rows.length)       return { success: false, reason: 'Keypair not found.' };
            if (rows[0].is_default) return { success: false, reason: 'The default keypair cannot be removed.' };
            if (rows[0].is_daily)   return { success: false, reason: 'The daily keypair cannot be removed.' };
            await dbm.executeQuery(client, 'DELETE FROM keypair WHERE id = $1', [rows[0].id]);
            return { success: true };
        });
    }

    async getKeypairByName(userId, name) {
        return dbm.withClient((client) =>
            dbm.executeQuery(
                client,
                'SELECT id, name, public_key, private_key_enc, share_id FROM keypair WHERE user_id = $1 AND name = $2',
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
        return dbm.withClient((client) =>
            dbm.executeQuery(
                client,
                'SELECT id, name, user_id, public_key FROM keypair WHERE id = $1 LIMIT 1',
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
        if (constants.RESERVED_NAMES.has(newName.toLowerCase())) {
            return { success: false, reason: `"${newName}" is a reserved keypair name.` };
        }
        return dbm.withClient(async (client) => {
            const rows = await dbm.executeQuery(
                client,
                id
                    ? 'SELECT id, is_default, is_daily FROM keypair WHERE id = $1 AND user_id = $2'
                    : 'SELECT id, is_default, is_daily FROM keypair WHERE name = $1 AND user_id = $2',
                id ? [id, userId] : [name, userId],
            );
            if (!rows.length)       return { success: false, reason: 'Keypair not found.' };
            if (rows[0].is_default) return { success: false, reason: 'The default keypair cannot be renamed.' };
            if (rows[0].is_daily)   return { success: false, reason: 'The daily keypair cannot be renamed.' };
            try {
                await dbm.executeQuery(
                    client,
                    'UPDATE keypair SET name = $1 WHERE id = $2',
                    [newName, rows[0].id],
                );
            } catch (err) {
                if (err.code === '23505') {
                    return { success: false, reason: `You already have a keypair named \`${newName}\`.` };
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
     */
    async shareKeypair(userId, { name, id }, password) {
        const passwordHash = passwordService.hashPassword(password);
        return dbm.withClient(async (client) => {
            const rows = await dbm.executeQuery(
                client,
                id
                    ? 'SELECT id, is_default, is_daily FROM keypair WHERE id = $1 AND user_id = $2'
                    : 'SELECT id, is_default, is_daily FROM keypair WHERE name = $1 AND user_id = $2',
                id ? [id, userId] : [name, userId],
            );
            if (!rows.length)       return { success: false, reason: 'Keypair not found.' };
            if (rows[0].is_default) return { success: false, reason: 'The default keypair cannot be shared.' };
            if (rows[0].is_daily)   return { success: false, reason: 'The daily keypair cannot be shared.' };
            await dbm.executeQuery(
                client,
                'UPDATE keypair SET is_shared = TRUE, share_password_hash = $1 WHERE id = $2',
                [passwordHash, rows[0].id],
            );
            return { success: true, id: rows[0].id };
        });
    }

    /**
     * Revoke sharing for a keypair — clears the shared flag and stored password hash.
     */
    async stopShareKeypair(userId, { name, id }) {
        return dbm.withClient(async (client) => {
            const rows = await dbm.executeQuery(
                client,
                id
                    ? 'SELECT id FROM keypair WHERE id = $1 AND user_id = $2'
                    : 'SELECT id FROM keypair WHERE name = $1 AND user_id = $2',
                id ? [id, userId] : [name, userId],
            );
            if (!rows.length) return { success: false, reason: 'Keypair not found.' };
            await dbm.executeQuery(
                client,
                'UPDATE keypair SET is_shared = FALSE, share_password_hash = NULL WHERE id = $1',
                [rows[0].id],
            );
            return { success: true };
        });
    }

    /**
     * Import (duplicate) a shared keypair under the importing user's account.
     * Verifies the password, then inserts a new row with a fresh UUID and stores
     * the original keypair's ID in share_id so the importer can decrypt messages
     * that were encrypted to the original ID.
     */
    async importKeypair(importingUserId, keypairId, password, customName) {
        return dbm.withClient(async (client) => {
            const rows = await dbm.executeQuery(
                client,
                `SELECT id, user_id, name, public_key, private_key_enc, share_password_hash
                 FROM keypair WHERE id = $1 AND is_shared = TRUE`,
                [keypairId],
            );
            if (!rows.length) return { success: false, reason: 'Keypair not found or not shared.' };
            const kp = rows[0];
            if (kp.user_id === importingUserId) {
                return { success: false, reason: 'You cannot import your own keypair.' };
            }
            if (!passwordService.verifyPassword(password, kp.share_password_hash)) {
                return { success: false, reason: 'Incorrect password.' };
            }
            const importName = customName ?? `imported-${keypairId.slice(0, 8)}`;
            try {
                const newRows = await dbm.executeQuery(
                    client,
                    `INSERT INTO keypair (user_id, name, public_key, private_key_enc, share_id)
                     VALUES ($1, $2, $3, $4, $5) RETURNING id`,
                    [importingUserId, importName, kp.public_key, kp.private_key_enc, keypairId],
                );
                return { success: true, id: newRows[0].id, name: importName };
            } catch (err) {
                if (err.code === '23505') {
                    return { success: false, reason: `You already have a keypair named \`${importName}\`. Provide a custom \`name\` to avoid the conflict.` };
                }
                throw err;
            }
        });
    }

    /**
     * Retrieve a keypair row (including encrypted private key) for export.
     * Only returns keypairs owned by the requesting user.
     */
    async exportKeypair(userId, { name, id }) {
        return dbm.withClient((client) =>
            dbm.executeQuery(
                client,
                id
                    ? 'SELECT id, name, public_key, private_key_enc FROM keypair WHERE id = $1 AND user_id = $2'
                    : 'SELECT id, name, public_key, private_key_enc FROM keypair WHERE name = $1 AND user_id = $2',
                id ? [id, userId] : [name, userId],
            ).then(rows => rows[0] ?? null),
        );
    }

}

const keypairService = new KeypairService();
module.exports = keypairService;