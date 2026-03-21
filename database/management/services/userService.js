const dbm                  = require('../databaseManagement');
const logger               = require('../../../logger');
const serviceInputValidator = require('../../../utils/helpers/ServiceInputValidator');

class UserService {

  /**
   * Creates a new discord_user row. No-ops silently if the user already exists.
   *
   * @param {string} userId - The Discord user snowflake ID.
   * @returns {Promise<boolean>} True if the row was created; false if it already existed.
   */
  async createUser(userId) {
    const result = await dbm.query(
      'INSERT INTO discord_user (id) VALUES ($1) ON CONFLICT (id) DO NOTHING RETURNING *;',
      [userId],
    );

    if (result && result.length > 0) {
      logger.debug('User created:', result[0]);
    } else {
      logger.debug('User already exists or no rows were returned.');
    }

    return result && result.length > 0;
  }

  /**
   * Fetches a single discord_user row by its snowflake ID.
   *
   * @param {string} userId - The Discord user snowflake ID.
   * @returns {Promise<object|null>} The user row, or null if not found.
   */
  async getUserById(userId) {
    const result = await dbm.query(
      'SELECT * FROM discord_user WHERE id = $1;',
      [userId],
    );

    if (result && result.length > 0) {
      logger.debug('User found:', result[0]);
    } else {
      logger.debug('User not found');
    }

    return result && result.length > 0 ? result[0] : null;
  }

  /**
   * Returns the current auto-decrypt setting for a user.
   *
   * @param {string} userId - The Discord user snowflake ID.
   * @returns {Promise<boolean>} True if auto-decrypt is enabled; false otherwise.
   */
  async getAutoDecrypt(userId) {
    const rows = await dbm.query(
      'SELECT auto_decrypt FROM discord_user WHERE id = $1',
      [userId],
    );
    return rows[0]?.auto_decrypt ?? false;
  }

  /**
   * Updates the auto-decrypt setting for a user.
   *
   * @param {string} userId - The Discord user snowflake ID.
   * @param {boolean} enabled - Whether auto-decrypt should be enabled.
   * @returns {Promise<void>}
   */
  async setAutoDecrypt(userId, enabled) {
    return dbm.query(
      'UPDATE discord_user SET auto_decrypt = $1 WHERE id = $2',
      [enabled, userId],
    );
  }

}

const userService = serviceInputValidator.decorate(new UserService(), {
  createUser:     [(v) => serviceInputValidator.assertSnowflake(v)],
  getUserById:    [(v) => serviceInputValidator.assertSnowflake(v)],
  getAutoDecrypt: [(v) => serviceInputValidator.assertSnowflake(v)],
  setAutoDecrypt: [(v) => serviceInputValidator.assertSnowflake(v)],
});

module.exports = userService;
