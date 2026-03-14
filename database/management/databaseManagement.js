const { Pool } = require('pg');
const logger = require('../../logger');
require('dotenv').config();

/**
 * DatabaseManagement is a singleton that owns the pg connection pool and
 * exposes helpers used by every database service.
 *
 * Import it and call methods directly:
 *   const db = require('./databaseManagement');
 *   await db.withClient(async client => { ... });
 */
class DatabaseManagement {

    constructor() {
        this.pool = new Pool({
            user:     process.env.DB_USER,
            host:     process.env.DB_HOST,
            database: process.env.DB_NAME,
            password: process.env.DB_PASSWORD,
            port:     process.env.DB_PORT,
        });
    }

    /**
     * Run a single SQL query on an already-acquired client.
     * @param {import('pg').PoolClient} client
     * @param {string} queryText
     * @param {any[]} [values]
     * @returns {Promise<any[]>} rows
     */
    async executeQuery(client, queryText, values) {
        try {
            const res = await client.query(queryText, values);
            return res.rows;
        } catch (err) {
            logger.error('Error executing query', err.stack);
            throw err;
        }
    }

    /**
     * HOF that wraps a function so it automatically acquires and releases a
     * pool client. Intended for service methods that accept a client as their
     * first argument.
     *
     * @param {Function} func - async (client, ...args) => result
     * @returns {Function} async (...args) => result
     */
    connectionHandling(func) {
        return async (...args) => {
            const client = await this.pool.connect();
            try {
                return await func(client, ...args);
            } catch (error) {
                logger.error(`Error during ${func.name}:`, error);
                throw error;
            } finally {
                client.release();
            }
        };
    }

    /**
     * Acquire a client, run `fn(client)`, then release.
     * @param {(client: import('pg').PoolClient) => Promise<T>} fn
     * @returns {Promise<T>}
     * @template T
     */
    async withClient(fn) {
        const client = await this.pool.connect();
        try {
            return await fn(client);
        } finally {
            client.release();
        }
    }

    /**
     * Acquire a client, BEGIN a transaction, run `fn(client)`, then COMMIT.
     * Automatically ROLLBACKs on error.
     * @param {(client: import('pg').PoolClient) => Promise<T>} fn
     * @returns {Promise<T>}
     * @template T
     */
    async withTransaction(fn) {
        const client = await this.pool.connect();
        try {
            await client.query('BEGIN');
            const result = await fn(client);
            await client.query('COMMIT');
            return result;
        } catch (err) {
            await client.query('ROLLBACK');
            throw err;
        } finally {
            client.release();
        }
    }
}

module.exports = new DatabaseManagement();

