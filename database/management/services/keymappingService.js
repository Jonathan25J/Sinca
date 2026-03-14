const dbm    = require('../databaseManagement');
const logger = require('../../../logger');

class KeymappingService {

    async createKeymapping(userId, name, keypairId) {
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

    async listKeymappings(userId) {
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

    async removeKeymapping(userId, { name, id }) {
        return dbm.withClient(async (client) => {
            const rows = await dbm.executeQuery(
                client,
                id
                    ? 'SELECT id FROM keymapping WHERE id = $1 AND user_id = $2'
                    : 'SELECT id FROM keymapping WHERE name = $1 AND user_id = $2',
                id ? [id, userId] : [name, userId],
            );
            if (!rows.length) return { success: false, reason: 'Keymapping not found.' };
            await dbm.executeQuery(client, 'DELETE FROM keymapping WHERE id = $1', [rows[0].id]);
            return { success: true };
        });
    }

    async getKeymappingByName(userId, name) {
        return dbm.withClient((client) =>
            dbm.executeQuery(
                client,
                'SELECT id, name, keypair_id FROM keymapping WHERE user_id = $1 AND name = $2',
                [userId, name],
            ).then(rows => rows[0] ?? null),
        );
    }

}

const keymappingService = new KeymappingService();
module.exports = keymappingService;
