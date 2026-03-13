const {
    ContextMenuCommandBuilder,
    ApplicationCommandType,
    MessageFlags,
    ModalBuilder,
    TextInputBuilder,
    TextInputStyle,
    ActionRowBuilder,
    InteractionContextType,
} = require('discord.js');
const keypairService = require('../../database/management/services/keypairService');
const cryptoUtil     = require('../../utils/crypto');
const embedUtil      = require('../../utils/embedBuilder');
const logger         = require('../../logger');

/** Prefix used in modal custom IDs so interactionCreate can route them here. */
const MODAL_PREFIX = 'sinca-decrypt';

module.exports = {
    data: new ContextMenuCommandBuilder()
        .setName('Decrypt Message')
        .setType(ApplicationCommandType.Message)
        .setContexts(InteractionContextType.PrivateChannel, InteractionContextType.Guild),

    /**
     * Called when the user right-clicks a message and selects "Decrypt Message".
     * Validates that the target message contains a Sinca encrypted payload, then
     * shows a modal asking for the keypair name to decrypt with.
     *
     * @param {import('discord.js').MessageContextMenuCommandInteraction} interaction
     */
    async execute(interaction) {
        const embed = interaction.targetMessage.embeds?.[0];
        if (!embed?.description) {
            return interaction.reply({
                embeds: [embedUtil.create().setDescription('This message does not contain an encrypted payload.')],
                flags: MessageFlags.Ephemeral,
            });
        }

        // Validate the payload is parseable before asking for a keypair name.
        try {
            cryptoUtil.deserializePayload(embed.description.trim());
        } catch {
            return interaction.reply({
                embeds: [embedUtil.create().setDescription('This message does not contain a valid Sinca encrypted payload.')],
                flags: MessageFlags.Ephemeral,
            });
        }

        // Store channelId:messageId in the modal custom ID so the submit handler
        // can re-fetch the original message. Max modal custom ID length is 100
        // chars; channelId + messageId are both ≤ 20 digits, total ≤ 56 chars.
        const modal = new ModalBuilder()
            .setCustomId(`${MODAL_PREFIX}:${interaction.channelId}:${interaction.targetMessage.id}`)
            .setTitle('Decrypt Message');

        const keypairInput = new TextInputBuilder()
            .setCustomId('keypair')
            .setLabel('Your keypair name')
            .setStyle(TextInputStyle.Short)
            .setRequired(true)
            .setPlaceholder('default');

        modal.addComponents(new ActionRowBuilder().addComponents(keypairInput));
        await interaction.showModal(modal);
    },

    /**
     * Called by `interactionCreate` when a modal with prefix `sinca-decrypt` is
     * submitted. Fetches the original message, extracts the payload, and decrypts
     * it ephemerally for the submitting user.
     *
     * @param {import('discord.js').ModalSubmitInteraction} interaction
     * @param {[string, string]} args — [channelId, messageId] parsed from customId
     */
    async handleModal(interaction, [channelId, messageId]) {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });

        const userId      = interaction.user.id;
        const keypairName = interaction.fields.getTextInputValue('keypair').trim();

        // Re-fetch the original message to extract the encrypted payload.
        let targetMessage;
        try {
            const channel = await interaction.client.channels.fetch(channelId);
            targetMessage = await channel.messages.fetch(messageId);
        } catch (err) {
            logger.error('Failed to fetch message for context menu decrypt:', err);
            return interaction.editReply({
                embeds: [embedUtil.create().setDescription('Could not retrieve the original message. It may have been deleted.')],
            });
        }

        const embed = targetMessage.embeds?.[0];
        if (!embed?.description) {
            return interaction.editReply({
                embeds: [embedUtil.create().setDescription('The original message no longer contains an encrypted payload.')],
            });
        }

        let parsed;
        try {
            parsed = cryptoUtil.deserializePayload(embed.description.trim());
        } catch {
            return interaction.editReply({
                embeds: [embedUtil.create().setDescription('Invalid encrypted message format.')],
            });
        }

        try {
            await keypairService.provisionUserKeypairs(userId);
        } catch (err) {
            logger.error('provisionUserKeypairs failed:', err);
            return interaction.editReply({
                embeds: [embedUtil.create().setDescription('Failed to initialize your keypairs.')],
            });
        }

        const ownKp = await keypairService.getKeypairByName(userId, keypairName);
        if (!ownKp) {
            return interaction.editReply({
                embeds: [embedUtil.create().setDescription(`You don't have a keypair named \`${keypairName}\`.`)],
            });
        }

        const isRecipient = parsed.r === ownKp.id;
        const isSender    = parsed.s === ownKp.id;

        if (!isRecipient && !isSender) {
            return interaction.editReply({
                embeds: [embedUtil.create().setDescription(`This message was not encrypted for the \`${keypairName}\` keypair.`)],
            });
        }

        const otherKpId = isRecipient ? parsed.s : parsed.r;
        const otherKp   = await keypairService.getKeypairById(otherKpId);
        if (!otherKp) {
            return interaction.editReply({
                embeds: [embedUtil.create().setDescription("The other party's keypair no longer exists.")],
            });
        }

        try {
            const plaintext = cryptoUtil.decryptMessage(parsed, ownKp.private_key_enc, otherKp.public_key);
            return interaction.editReply({
                embeds: [embedUtil.create().setTitle('Decrypted Message').setDescription(plaintext)],
            });
        } catch {
            return interaction.editReply({
                embeds: [embedUtil.create().setDescription(
                    'Decryption failed. The message may have been tampered with or the wrong keypair was used.',
                )],
            });
        }
    },
};
