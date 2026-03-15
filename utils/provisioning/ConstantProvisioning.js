/**
 * Shared constantProvisioning used across multiple modules.
 * Exported as a singleton instance so it follows the project's class-export convention.
 */
class ConstantProvisioning {

    /** Matches a standard UUID (case-insensitive). */
    UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    /** Keypair names that are system-reserved and cannot be created, removed, or shared. */
    RESERVED_NAMES = new Set(['default', 'daily']);

    /** Maximum plaintext length accepted by the encrypt command. */
    MAX_PLAINTEXT_LEN = 1200;

}

module.exports = new ConstantProvisioning();
