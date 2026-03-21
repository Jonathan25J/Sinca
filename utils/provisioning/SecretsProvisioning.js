const fs   = require('node:fs');
const path = require('node:path');
require('dotenv').config();

/**
 * SecretsProvisioning — loads all configuration at startup.
 *
 * Two mechanisms run in sequence inside the constructor:
 *
 * 1. dotenv — reads .env and populates process.env with non-sensitive config
 *    (POSTGRES_DB, POSTGRES_USER, DB_HOST, DB_PORT). Inside Docker Compose
 *    these are already injected by env_file / environment, so dotenv is a
 *    no-op there (already-set variables are never overwritten by dotenv).
 *    For local development outside Docker, dotenv provides the values.
 *
 * 2. Docker secrets — sensitive values (APP_TOKEN, APP_CLIENT_ID,
 *    KEY_ENCRYPTION_KEY, POSTGRES_PASSWORD) are never stored in .env. In
 *    Docker they are mounted at /run/secrets/<name>. Locally, point
 *    SECRETS_DIR at ./secrets so the same code path works:
 *      SECRETS_DIR=./secrets node index.js
 *
 * Already-set process.env entries are never overwritten by either mechanism.
 */
class SecretsProvisioning {
    constructor() {
        const secretsDir = process.env.SECRETS_DIR ?? '/run/secrets';
        const secretMap = {
            APP_TOKEN:          'app_token',
            APP_CLIENT_ID:      'app_client_id',
            KEY_ENCRYPTION_KEY: 'key_encryption_key',
            POSTGRES_PASSWORD:  'postgres_password',
        };
        for (const [envKey, secretName] of Object.entries(secretMap)) {
            if (process.env[envKey]) continue;
            try {
                process.env[envKey] = fs.readFileSync(
                    path.join(secretsDir, secretName), 'utf8',
                ).trim();
            } catch {
                // Secret file absent; validation below will catch it.
            }
        }

        const missing = Object.keys(secretMap).filter(key => !process.env[key]);
        if (missing.length > 0) {
            throw new Error(
                `Missing required secrets: ${missing.join(', ')}. ` +
                'Provide them via Docker secrets or set the environment variables directly.',
            );
        }
    }
}

module.exports = new SecretsProvisioning();
