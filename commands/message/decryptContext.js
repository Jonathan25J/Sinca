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
const keypairService        = require('../../database/management/services/keypairService');
const userService           = require('../../database/management/services/userService');
const cryptoService            = require('../../utils/services/CryptoService');
const embedBuilderFactory             = require('../../utils/factory/EmbedBuilderFactory');
const logger                = require('../../logger');
const messageContextHelper  = require('../../utils/helpers/MessageContextHelper');

/** Prefix used in modal custom IDs so interactionCreate can route them here. */
const MODAL_PREFIX = 'sinca-decrypt';

module.exports = {
    /* Stryker disable all */
    data: new ContextMenuCommandBuilder()
        .setName('Decrypt Message')
        .setType(ApplicationCommandType.Message)
        .setContexts(InteractionContextType.PrivateChannel, InteractionContextType.Guild),
    /* Stryker restore all */

    /**
     * Called when the user right-clicks a message and selects "Decrypt Message".
     * Validates that the target message contains a Sinca encrypted payload, then
     * either decrypts automatically (if auto-decrypt is enabled) or shows a modal
     * asking for the keypair name to decrypt with.
     *
     * @param {import('discord.js').MessageContextMenuCommandInteraction} interaction
     */
    async execute(interaction) {
        const embed = interaction.targetMessage.embeds?.[0];
        if (!embed?.description) {
            return interaction.reply({
                embeds: [embedBuilderFactory.create().setDescription('This message does not contain an encrypted payload.')],
                flags: MessageFlags.Ephemeral,
            });
        }

        let parsed;
        try {
            parsed = cryptoService.deserializePayload(extractPayload(embed.description));
        } catch {
            return interaction.reply({
                embeds: [embedBuilderFactory.create().setDescription('This message does not contain a valid Sinca encrypted payload.')],
                flags: MessageFlags.Ephemeral,
            });
        }

        const autoDecrypt = await userService.getAutoDecrypt(interaction.user.id);
        if (autoDecrypt) {
            await interaction.deferReply({ flags: MessageFlags.Ephemeral });
            return autoDecryptMessage(interaction, parsed);
        }

        // Store channelId:messageId in the modal custom ID so the submit handler
        // can re-fetch the original message. Max modal custom ID length is 100
        // chars; channelId + messageId are both ≤ 20 digits, total ≤ 56 chars.
        await interaction.showModal(buildDecryptModal(interaction.channelId, interaction.targetMessage.id));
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
        const keypairName = interaction.fields.getTextInputValue('keypair').trim() || 'default';

        const targetMessage = await messageContextHelper.fetchTargetMessage(interaction, channelId, messageId);
        if (!targetMessage) return;

        const embed = targetMessage.embeds?.[0];
        if (!embed?.description) {
            return interaction.editReply({
                embeds: [embedBuilderFactory.create().setDescription('The original message no longer contains an encrypted payload.')],
            });
        }

        let parsed;
        try {
            parsed = cryptoService.deserializePayload(extractPayload(embed.description));
        } catch {
            return interaction.editReply({
                embeds: [embedBuilderFactory.create().setDescription('Invalid encrypted message format.')],
            });
        }

        const ownKp = await messageContextHelper.resolveKeypairByName(interaction, userId, keypairName);
        if (!ownKp) return;

        const [senderKp, recipientKp] = await Promise.all([
            keypairService.getKeypairById(parsed.s),
            keypairService.getKeypairById(parsed.r),
        ]);

        const isRecipient = parsed.r === ownKp.id
            || (ownKp.share_id && parsed.r === ownKp.share_id)
            || (recipientKp?.share_id && recipientKp.share_id === ownKp.id);
        const isSender    = parsed.s === ownKp.id
            || (ownKp.share_id && parsed.s === ownKp.share_id)
            || (senderKp?.share_id && senderKp.share_id === ownKp.id);

        if (!isRecipient && !isSender) {
            return interaction.editReply({
                embeds: [embedBuilderFactory.create().setDescription(`This message was not encrypted for the \`${keypairName}\` keypair.`)],
            });
        }

        const otherKp = isRecipient ? senderKp : recipientKp; // Maybe removed in the future
        if (!otherKp) {
            return interaction.editReply({
                embeds: [embedBuilderFactory.create().setDescription("The other party's keypair no longer exists.")],
            });
        }

        try {
            const plaintext = cryptoService.decryptMessage(parsed, ownKp.private_key_enc, !isRecipient, senderKp.signing_public_key);
            return interaction.editReply({
                embeds: [embedBuilderFactory.create().setTitle('Decrypted Message').setDescription(plaintext)],
            });
        } catch {
            return interaction.editReply({
                embeds: [embedBuilderFactory.create().setDescription(
                    'Decryption failed. The message may have been tampered with or the wrong keypair was used.',
                )],
            });
        }
    },
};

function buildDecryptModal(channelId, messageId) {
    const keypairInput = new TextInputBuilder()
        .setCustomId('keypair')
        .setLabel('Your keypair name (leave blank for default)')
        .setStyle(TextInputStyle.Short)
        .setRequired(false)
        .setPlaceholder('default');

    return new ModalBuilder()
        .setCustomId(`${MODAL_PREFIX}:${channelId}:${messageId}`)
        .setTitle('Decrypt Message')
        .addComponents(new ActionRowBuilder().addComponents(keypairInput));
}

/**
 * Perform automatic decryption for a validated payload without requiring the
 * user to specify a keypair. Finds the user's keypair that matches the payload
 * and decrypts the message directly.
 *
 * @param {import('discord.js').MessageContextMenuCommandInteraction} interaction
 * @param {object} parsed - Deserialized payload from the target message embed.
 */
async function autoDecryptMessage(interaction, parsed) {
    const userId = interaction.user.id;

    const ownKp = await keypairService.findKeypairForPayload(userId, parsed.s, parsed.r);
    if (!ownKp) {
        return interaction.editReply({
            embeds: [embedBuilderFactory.create().setDescription('No keypair found that can decrypt this message.')],
        });
    }

    const otherKpId = ownKp.is_recipient ? parsed.s : parsed.r;
    const otherKp   = await keypairService.getKeypairById(otherKpId);
    if (!otherKp) {
        return interaction.editReply({
            embeds: [embedBuilderFactory.create().setDescription("The other party's keypair no longer exists.")],
        });
    }

    // Always verify the sender's signature — fetch the sender keypair separately
    // when the current user is the sender (otherKp is then the recipient).
    const senderKp = ownKp.is_recipient
        ? otherKp
        : await keypairService.getKeypairById(parsed.s);
    if (!senderKp) {
        return interaction.editReply({
            embeds: [embedBuilderFactory.create().setDescription("The sender's keypair no longer exists.")],
        });
    }

    try {
        const plaintext = cryptoService.decryptMessage(parsed, ownKp.private_key_enc, !ownKp.is_recipient, senderKp.signing_public_key);
        return interaction.editReply({
            embeds: [embedBuilderFactory.create().setTitle('Decrypted Message').setDescription(plaintext)],
        });
    } catch {
        return interaction.editReply({
            embeds: [embedBuilderFactory.create().setDescription(
                'Decryption failed. The message may have been tampered with or the wrong keypair was used.',
            )],
        });
    }
}

/**
 * Extract the base64 payload from an embed description.
 * /message encrypt optionally prepends a user mention followed by '\n\n' before
 * the payload. This function strips that prefix so the payload can be parsed.
 */
function extractPayload(description) {
    const trimmed = description.trim();
    const sepIdx  = trimmed.indexOf('\n\n');
    return sepIdx !== -1 ? trimmed.slice(sepIdx + 2).trim() : trimmed;
}
