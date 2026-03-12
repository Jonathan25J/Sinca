const { Pool } = require('pg');
const logger = require('../../logger');
require('dotenv').config();

const pool = new Pool({
    user: process.env.DB_USER,
    host: process.env.DB_HOST,
    database: process.env.DB_NAME,
    password: process.env.DB_PASSWORD,
    port: process.env.DB_PORT,
});

async function executeQuery(client, queryText, values) {
    try {
        const res = await client.query(queryText, values);
        return res.rows;
    } catch (err) {
        logger.error('Error executing query', err.stack);
        throw err;
    }
}

function connectionHandling(func) {
    return async function (...args) {
        const client = await pool.connect();
        try {
            const result = await func(client, ...args);
            return result;
        } catch (error) {
            logger.error(`Error during ${func.name}:`, error);
            throw error;
        } finally {
            client.release();
        }
    };
}

async function withClient(fn) {
    const client = await pool.connect();
    try {
        return await fn(client);
    } finally {
        client.release();
    }
}

async function withTransaction(fn) {
    const client = await pool.connect();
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

module.exports = { pool, connectionHandling, executeQuery, withClient, withTransaction };
