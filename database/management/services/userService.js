const dbm    = require('../databaseManagement');
const logger = require('../../../logger');

class UserService {

  /**
   * Creates a new discord_user row. No-ops silently if the user already exists.
   *
   * @param {string} userId - The Discord user snowflake ID.
   * @returns {Promise<boolean>} True if the row was created; false if it already existed.
   */
  async createUser(userId) {
    return dbm.withClient(async (client) => {
      const result = await dbm.executeQuery(
        client,
        'INSERT INTO discord_user (id) VALUES ($1) ON CONFLICT (id) DO NOTHING RETURNING *;',
        [userId],
      );

      if (result && result.length > 0) {
        logger.debug('User created:', result[0]);
      } else {
        logger.debug('User already exists or no rows were returned.');
      }

      return result && result.length > 0;
    });
  }

  /**
   * Fetches a single discord_user row by its snowflake ID.
   *
   * @param {string} userId - The Discord user snowflake ID.
   * @returns {Promise<object|null>} The user row, or null if not found.
   */
  async getUserById(userId) {
    return dbm.withClient(async (client) => {
      const result = await dbm.executeQuery(
        client,
        'SELECT * FROM discord_user WHERE id = $1;',
        [userId],
      );

      if (result && result.length > 0) {
        logger.debug('User found:', result[0]);
      } else {
        logger.debug('User not found');
      }

      return result && result.length > 0 ? result[0] : null;
    });
  }

}

const userService = new UserService();

module.exports = userService;
