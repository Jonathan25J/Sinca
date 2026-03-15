const keypairService = require('../../database/management/services/keypairService');
const logger         = require('../../logger');

/**
 * UserProvisioning is a singleton middleware that ensures each user's default
 * and daily keypairs are provisioned exactly once per calendar day. An in-memory
 * cache tracks the last provisioning date per user so subsequent interactions
 * within the same day skip the database work entirely.
 *
 * Usage (from interactionCreate.js):
 *   await userProvisioning.ensureProvisioned(interaction.user.id);
 */
class UserProvisioning {

    constructor() {
        /** @type {Map<string, string>} userId → dateString (e.g. "Sat Mar 15 2026") */
        this._cache = new Map();
    }

    /**
     * Provision the user's default and daily keypairs if they have not been
     * provisioned today. No-ops silently when the user was already provisioned.
     *
     * @param {string} userId - The Discord user snowflake ID.
     * @returns {Promise<void>}
     */
    async ensureProvisioned(userId) {
        const today = new Date().toDateString();
        if (this._cache.get(userId) === today) return;

        await keypairService.provisionUserKeypairs(userId);
        this._cache.set(userId, today);
        logger.debug(`Provisioned keypairs for user ${userId}`);
    }
}

const userProvisioning = new UserProvisioning();
module.exports = userProvisioning;
