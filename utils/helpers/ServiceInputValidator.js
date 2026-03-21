const constantProvisioning = require('../provisioning/ConstantProvisioning');

/**
 * ServiceInputValidator provides format validation for common input types
 * accepted by database service methods. Each method throws an Error with
 * code 'INVALID_INPUT' when validation fails, catching programmer errors
 * before they reach the database layer.
 *
 * Validation is intentionally strict — these are defensive guards against
 * data that should have already been validated by the command layer.
 */
class ServiceInputValidator {

    /** Matches a Discord snowflake ID (17–19 decimal digits). */
    SNOWFLAKE_RE = /^\d{17,19}$/;

    /**
     * Assert that value is a valid Discord snowflake ID (17–19 decimal digits).
     *
     * @param {string} value - The value to validate.
     * @param {string} [label='userId'] - Label used in the error message.
     * @throws {Error} With code 'INVALID_INPUT' when validation fails.
     */
    assertSnowflake(value, label = 'userId') {
        if (typeof value !== 'string' || !this.SNOWFLAKE_RE.test(value)) {
            const err = new Error(`Invalid ${label}: expected a Discord snowflake, got "${value}"`);
            err.code = 'INVALID_INPUT';
            throw err;
        }
    }

    /**
     * Assert that value is a valid UUID (RFC 4122 format).
     *
     * @param {string} value - The value to validate.
     * @param {string} [label='id'] - Label used in the error message.
     * @throws {Error} With code 'INVALID_INPUT' when validation fails.
     */
    assertUuid(value, label = 'id') {
        if (typeof value !== 'string' || !constantProvisioning.UUID_RE.test(value)) {
            const err = new Error(`Invalid ${label}: expected a UUID, got "${value}"`);
            err.code = 'INVALID_INPUT';
            throw err;
        }
    }

    /**
     * Assert that value is a non-empty string of at most 100 characters.
     *
     * @param {string} value - The value to validate.
     * @param {string} [label='name'] - Label used in the error message.
     * @throws {Error} With code 'INVALID_INPUT' when validation fails.
     */
    assertName(value, label = 'name') {
        if (typeof value !== 'string' || value.trim().length === 0 || value.length > 100) {
            const err = new Error(`Invalid ${label}: must be a non-empty string of at most 100 characters`);
            err.code = 'INVALID_INPUT';
            throw err;
        }
    }

}

const serviceInputValidator = new ServiceInputValidator();
module.exports = serviceInputValidator;
