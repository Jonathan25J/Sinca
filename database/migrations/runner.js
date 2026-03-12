const { Pool } = require('pg');
const fs = require('node:fs');
const path = require('node:path');
const logger = require('../../logger');
require('dotenv').config();

const MIGRATIONS_DIR = __dirname;

async function runMigrations() {
    const pool = new Pool({
        user: process.env.DB_USER,
        host: process.env.DB_HOST,
        database: process.env.DB_NAME,
        password: process.env.DB_PASSWORD,
        port: process.env.DB_PORT,
    });

    const client = await pool.connect();
    try {
        await client.query(`
            CREATE TABLE IF NOT EXISTS schema_migrations (
                version VARCHAR(255) PRIMARY KEY,
                applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );
        `);

        const { rows: applied } = await client.query('SELECT version FROM schema_migrations ORDER BY version;');
        const appliedVersions = new Set(applied.map(r => r.version));

        const files = fs.readdirSync(MIGRATIONS_DIR)
            .filter(f => f.endsWith('.sql'))
            .sort();

        for (const file of files) {
            const version = path.basename(file, '.sql');
            if (appliedVersions.has(version)) {
                logger.debug(`Migration ${version} already applied, skipping.`);
                continue;
            }

            const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8');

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

module.exports = { runMigrations };

if (require.main === module) {
    runMigrations().catch(err => {
        logger.error('Migration failed:', err);
        process.exit(1);
    });
}
