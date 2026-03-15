const keypairService = require('../database/management/services/keypairService');
const embedUtil      = require('./embedBuilder');
const logger         = require('../logger');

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
        } catch (err) {
            logger.error('Failed to fetch message for context menu command:', err);
            await interaction.editReply({
                embeds: [embedUtil.create().setDescription('Could not retrieve the original message. It may have been deleted.')],
            });
            return null;
        }
    }

    /**
     * Provisions the user's keypairs and resolves the named keypair. Replies
     * with an error and returns null if provisioning fails or the keypair does
     * not exist.
     *
     * @param {import('discord.js').ModalSubmitInteraction} interaction
     * @param {string} userId
     * @param {string} keypairName
     * @returns {Promise<object|null>}
     */
    async resolveKeypairByName(interaction, userId, keypairName) {
        try {
            await keypairService.provisionUserKeypairs(userId);
        } catch (err) {
            logger.error('provisionUserKeypairs failed:', err);
            await interaction.editReply({ embeds: [embedUtil.create().setDescription('Failed to initialize your keypairs.')] });
            return null;
        }

        const kp = await keypairService.getKeypairByName(userId, keypairName);
        if (!kp) {
            await interaction.editReply({
                embeds: [embedUtil.create().setDescription(`You don't have a keypair named \`${keypairName}\`.`)],
            });
        }
        return kp ?? null;
    }

}

module.exports = new MessageContextHelper();
