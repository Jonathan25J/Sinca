const { Pool } = require('pg');
const fs       = require('node:fs');
const path     = require('node:path');
const logger   = require('../../logger');
require('../../utils/provisioning/SecretsProvisioning');

const UP_DIR   = path.join(__dirname, 'up');
const DOWN_DIR = path.join(__dirname, 'down');

/**
 * MigrationRunner applies and rolls back numbered SQL migration files stored
 * alongside this file.
 *
 * Usage:
 *   const migrationRunner = require('./runner');
 *   await migrationRunner.run();              // apply pending migrations
 *   await migrationRunner.rollbackLast();     // undo most recent migration
 *   await migrationRunner.rollbackMigration('001_create_discord_user'); // specific version
 */
class MigrationRunner {

    _createPool() {
        return new Pool({
            user:     process.env.POSTGRES_USER,
            host:     process.env.DB_HOST,
            database: process.env.POSTGRES_DB,
            password: process.env.POSTGRES_PASSWORD,
            port:     process.env.DB_PORT,
        });
    }

    /**
     * Apply all pending migrations in ascending version order.
     * Each migration runs in its own transaction; a failure rolls back only
     * that migration and re-throws so the whole process exits with an error.
     */
    async run() {
        const pool   = this._createPool();
        const client = await pool.connect();
        try {
            await client.query(`
                CREATE TABLE IF NOT EXISTS schema_migrations (
                    version    VARCHAR(255) PRIMARY KEY,
                    applied_at TIMESTAMPTZ  NOT NULL DEFAULT NOW()
                );
            `);

            const { rows: applied } = await client.query('SELECT version FROM schema_migrations ORDER BY version;');
            const appliedVersions   = new Set(applied.map(r => r.version));

            const files = fs.readdirSync(UP_DIR)
                .filter(f => /^\d+.*\.sql$/.test(f))
                .sort();

            for (const file of files) {
                const version = path.basename(file, '.sql');
                if (appliedVersions.has(version)) {
                    logger.debug(`Migration ${version} already applied, skipping.`);
                    continue;
                }

                const sql = fs.readFileSync(path.join(UP_DIR, file), 'utf8');

                await client.query('BEGIN');
                try {
                    await client.query(sql);
                    await client.query('INSERT INTO schema_migrations (version) VALUES ($1);', [version]);
                    await client.query('COMMIT');
                    logger.info(`Migration ${version} applied successfully.`);
                } catch (err) {
                    await client.query('ROLLBACK');
                    logger.error(`Migration ${version} failed, rolled back:`, err);
                    throw err;
                }
            }
        } finally {
            client.release();
            await pool.end();
        }
    }

    /**
     * Roll back the single most-recently applied migration.
     */
    async rollbackLast() {
        const pool   = this._createPool();
        const client = await pool.connect();
        try {
            const { rows } = await client.query(
                'SELECT version FROM schema_migrations ORDER BY version DESC LIMIT 1',
            );
            if (!rows.length) {
                logger.info('No migrations to roll back.');
                return;
            }
            await this._applyRollback(client, rows[0].version);
        } finally {
            client.release();
            await pool.end();
        }
    }

    /**
     * Roll back a specific migration by version string.
     * @param {string} version — e.g. `'001_create_discord_user'`
     */
    async rollbackMigration(version) {
        const pool   = this._createPool();
        const client = await pool.connect();
        try {
            const { rows } = await client.query(
                'SELECT version FROM schema_migrations WHERE version = $1',
                [version],
            );
            if (!rows.length) throw new Error(`Migration ${version} has not been applied`);
            await this._applyRollback(client, version);
        } finally {
            client.release();
            await pool.end();
        }
    }

    /**
     * Execute a `.down.sql` file for the given version inside a transaction.
     * @param {import('pg').PoolClient} client
     * @param {string} version
     */
    async _applyRollback(client, version) {
        const downFile = path.join(DOWN_DIR, `${version}.down.sql`);
        if (!fs.existsSync(downFile)) {
            throw new Error(`No rollback file (.down.sql) found for migration: ${version}`);
        }
        const sql = fs.readFileSync(downFile, 'utf8');

        await client.query('BEGIN');
        try {
            await client.query(sql);
            await client.query('DELETE FROM schema_migrations WHERE version = $1', [version]);
            await client.query('COMMIT');
            logger.info(`Migration ${version} rolled back successfully.`);
        } catch (err) {
            await client.query('ROLLBACK');
            logger.error(`Rollback of ${version} failed:`, err);
            throw err;
        }
    }
}

const migrationRunner = new MigrationRunner();
module.exports = migrationRunner;

if (require.main === module) {
    const [,, command, version] = process.argv;
    const task = command === 'rollback'
        ? (version ? migrationRunner.rollbackMigration(version) : migrationRunner.rollbackLast())
        : migrationRunner.run();

    task.catch(err => {
        logger.error('Migration operation failed:', err);
        process.exit(1);
    });
}

