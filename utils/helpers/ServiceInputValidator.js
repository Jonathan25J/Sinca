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

    /**
     * Wrap a service instance so that registered validators fire automatically
     * before each public method call, keeping method bodies free of assertion
     * boilerplate.
     *
     * @param {object} instance - The service instance to wrap.
     * @param {Record<string, Array<((arg: any) => void) | null>>} schema
     *   Map from method name to an ordered list of per-argument validators.
     *   Pass null to skip validation for a specific positional argument.
     * @returns {object} A Proxy-wrapped instance with pre-call validation.
     */
    decorate(instance, schema) {
        return new Proxy(instance, {
            get(target, prop) {
                const value = target[prop];
                if (typeof value !== 'function' || !Object.prototype.hasOwnProperty.call(schema, prop)) {
                    return typeof value === 'function' ? value.bind(target) : value;
                }
                const validators = schema[prop];
                return function(...args) {
                    validators.forEach((validate, i) => {
                        if (typeof validate === 'function') validate(args[i]);
                    });
                    return value.apply(target, args);
                };
            },
        });
    }

}

const serviceInputValidator = new ServiceInputValidator();
module.exports = serviceInputValidator;
