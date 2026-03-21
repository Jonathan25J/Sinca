const keypairService = require('../../database/management/services/keypairService');
const keymappingService = require('../../database/management/services/keymappingService');
const constantProvisioning = require('../provisioning/ConstantProvisioning');
const embedBuilderFactory = require('../factory/EmbedBuilderFactory');
const i18n = require('../services/I18nService');

/**
 * CommandValidationHelper provides reusable validation helpers for slash command
 * interactions. Methods return `true` when validation passes, or send an
 * error embed via `editReply` and return `false` so the caller can bail out.
 */
class CommandValidationHelper {
  /**
   * Validates that exactly one of `name` or `id` is provided.
   * Sends an error embed to the interaction if neither or both are given.
   *
   * @param {import('discord.js').ChatInputCommandInteraction} interaction - The deferred interaction to reply on.
   * @param {string|null} name - The name option value (may be null).
   * @param {string|null} id   - The id option value (may be null).
   * @returns {Promise<boolean>} `true` if exactly one is provided; `false` after sending an error.
   */
  async validateNameOrId(interaction, name, id) {
    if (!name && !id) {
      await interaction.editReply({
        embeds: [embedBuilderFactory.create().setDescription(i18n.t('validation.provideNameOrId'))],
      });
      return false;
    }
    if (name && id) {
      await interaction.editReply({
        embeds: [embedBuilderFactory.create().setDescription(i18n.t('validation.provideOnlyNameOrId'))],
      });
      return false;
    }
    return true;
  }

  /**
   * Resolve a sender keypair by name or UUID, verifying ownership.
   * Returns the full keypair row, or null after sending an error reply.
   *
   * @param {import('discord.js').ChatInputCommandInteraction} interaction
   * @param {string} userId
   * @param {string} input - A keypair name or UUID.
   * @returns {Promise<object|null>}
   */
  async resolveSenderKeypair(interaction, userId, input) {
    if (constantProvisioning.UUID_RE.test(input)) {
      const kp = await keypairService.getKeypairById(input);
      if (!kp || kp.user_id !== userId) {
        await interaction.editReply({
          embeds: [
            embedBuilderFactory.create().setDescription(i18n.t('common.errors.keypairNotFoundById', { id: input })),
          ],
        });
        return null;
      }
      return kp;
    }
    const kp = await keypairService.getKeypairByName(userId, input);
    if (!kp) {
      await interaction.editReply({
        embeds: [
          embedBuilderFactory.create().setDescription(i18n.t('common.errors.keypairNotFoundByName', { name: input })),
        ],
      });
      return null;
    }
    return kp;
  }

  /**
   * Resolve a receiver keypair by UUID or keymapping name.
   * Returns `{ keypairId, keymappingId }` or null after sending an error reply.
   *
   * @param {import('discord.js').ChatInputCommandInteraction} interaction
   * @param {string} userId
   * @param {string} input - A keypair UUID or keymapping name.
   * @returns {Promise<{ keypairId: string, keymappingId: string|null }|null>}
   */
  async resolveReceiverForMapping(interaction, userId, input) {
    if (constantProvisioning.UUID_RE.test(input)) {
      const kp = await keypairService.getKeypairById(input);
      if (!kp) {
        await interaction.editReply({
          embeds: [
            embedBuilderFactory.create().setDescription(i18n.t('common.errors.keypairNotFoundById', { id: input })),
          ],
        });
        return null;
      }
      if (kp.user_id === userId) {
        await interaction.editReply({
          embeds: [embedBuilderFactory.create().setDescription(i18n.t('common.errors.cannotSetOwnReceiver'))],
        });
        return null;
      }
      return { keypairId: kp.id, keymappingId: null };
    }
    const mapping = await keymappingService.getKeymappingByName(userId, input);
    if (!mapping) {
      await interaction.editReply({
        embeds: [
          embedBuilderFactory
            .create()
            .setDescription(i18n.t('common.errors.keymappingNotFoundByName', { name: input })),
        ],
      });
      return null;
    }
    return { keypairId: mapping.keypair_id, keymappingId: mapping.id };
  }
}

const commandValidationHelper = new CommandValidationHelper();
module.exports = commandValidationHelper;
