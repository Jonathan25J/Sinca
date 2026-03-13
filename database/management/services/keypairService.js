const dbm         = require('../databaseManagement');
const cryptoUtil = require('../../../utils/crypto');
const logger     = require('../../../logger');

const RESERVED_NAMES = new Set(['default', 'daily']);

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
        if (RESERVED_NAMES.has(name.toLowerCase())) {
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
                `SELECT id, name, is_default, is_daily, created_at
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
                'SELECT id, name, public_key, private_key_enc FROM keypair WHERE user_id = $1 AND name = $2',
                [userId, name],
            ).then(rows => rows[0] ?? null),
        );
    }

    async getKeypairById(id) {
        return dbm.withClient((client) =>
            dbm.executeQuery(
                client,
                'SELECT id, name, user_id, public_key FROM keypair WHERE id = $1',
                [id],
            ).then(rows => rows[0] ?? null),
        );
    }

}

const keypairService = new KeypairService();
module.exports = keypairService;