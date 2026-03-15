const nodeCrypto = require('node:crypto');

class PasswordService {

    /**
     * Hashes a plaintext password using scrypt with a random salt.
     * Returns a single string in the format `salt:hash` suitable for storage.
     *
     * @param {string} password - The plaintext password to hash.
     * @returns {string} The salted hash string.
     */
    hashPassword(password) {
        const salt = nodeCrypto.randomBytes(16).toString('hex');
        const hash = nodeCrypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 }).toString('hex');
        return `${salt}:${hash}`;
    }

    /**
     * Verifies a plaintext password against a stored `salt:hash` string.
     * Uses a timing-safe comparison to prevent timing attacks.
     *
     * @param {string} password - The plaintext password to verify.
     * @param {string} stored   - The stored `salt:hash` string to compare against.
     * @returns {boolean} True if the password matches, false otherwise.
     */
    verifyPassword(password, stored) {
        try {
            const [salt, expectedHash] = stored.split(':');
            const actualHash = nodeCrypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 }).toString('hex');
            return nodeCrypto.timingSafeEqual(
                Buffer.from(actualHash, 'hex'),
                Buffer.from(expectedHash, 'hex'),
            );
        } catch {
            return false;
        }
    }

}

const passwordService = new PasswordService();
module.exports = passwordService;
