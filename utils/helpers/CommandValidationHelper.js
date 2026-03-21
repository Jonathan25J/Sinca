const embedBuilderFactory = require('../factory/EmbedBuilderFactory');
const i18n                = require('../services/I18nService');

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
}

const commandValidationHelperHelper = new CommandValidationHelper();
module.exports = commandValidationHelperHelper;
