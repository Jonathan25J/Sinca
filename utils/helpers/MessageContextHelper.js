const keypairService = require('../../database/management/services/keypairService');
const embedBuilderFactory      = require('../factory/EmbedBuilderFactory');
const i18n                     = require('../services/I18nService');

/**
 * Shared helpers for the "Encrypt Message" and "Decrypt Message" context menu
 * commands, extracted to avoid duplicating the same fetch/resolve logic.
 */
class MessageContextHelper {

    /**
     * Fetches the source message from the channel. Replies with an error and
     * returns null if the fetch fails (e.g. message deleted, channel inaccessible).
     *
     * @param {import('discord.js').ModalSubmitInteraction} interaction
     * @param {string} channelId
     * @param {string} messageId
     * @returns {Promise<import('discord.js').Message|null>}
     */
    async fetchTargetMessage(interaction, channelId, messageId) {
        try {
            const channel = await interaction.client.channels.fetch(channelId);
            return await channel.messages.fetch(messageId);
        } catch {
            await interaction.editReply({
                embeds: [embedBuilderFactory.create().setDescription(i18n.t('common.errors.messageFetchFailed'))],
            });
            return null;
        }
    }

    /**
     * Resolves a named keypair for the user. Replies with an error and returns
     * null if the keypair does not exist.
     *
     * @param {import('discord.js').ModalSubmitInteraction} interaction
     * @param {string} userId
     * @param {string} keypairName
     * @returns {Promise<object|null>}
     */
    async resolveKeypairByName(interaction, userId, keypairName) {
        const kp = await keypairService.getKeypairByName(userId, keypairName);
        if (!kp) {
            await interaction.editReply({
                embeds: [embedBuilderFactory.create().setDescription(i18n.t('common.errors.keypairNotFoundByName', { name: keypairName }))],
            });
        }
        return kp ?? null;
    }

}

module.exports = new MessageContextHelper();
