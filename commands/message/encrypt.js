const { SlashCommandSubcommandBuilder } = require('discord.js');
const keypairService    = require('../../database/management/services/keypairService');
const keymappingService = require('../../database/management/services/keymappingService');
const cryptoService        = require('../../utils/services/CryptoService');
const embedBuilderFactory         = require('../../utils/factory/EmbedBuilderFactory');
const logger            = require('../../logger');
const interactionHelper = require('../../utils/helpers/InteractionHelper');
const constantProvisioning         = require('../../utils/provisioning/ConstantProvisioning');

module.exports = {
    data: new SlashCommandSubcommandBuilder()
        .setName('encrypt')
        .setDescription('Encrypt a message with your keypair so another user can decrypt it')
        .addStringOption(opt => opt
            .setName('content')
            .setDescription('The plaintext message to encrypt')
            .setRequired(true)
            .setMaxLength(constantProvisioning.MAX_PLAINTEXT_LEN),
        )
        .addStringOption(opt => opt
            .setName('keypair')
            .setDescription('Name of your keypair to encrypt with')
            .setRequired(true),
        )
        .addStringOption(opt => opt
            .setName('receiver_keypair')
            .setDescription("Keypair ID or keymapping name of the recipient (leave empty to encrypt only for yourself)")
            .setRequired(false),
        )
        .addUserOption(opt => opt
            .setName('user')
            .setDescription('User to mention in the encrypted message')
            .setRequired(false),
        ),

    async execute(interaction) {
        await interaction.deferReply();

        const user        = interaction.user;
        const userId      = user.id;
        const content     = interaction.options.getString('content', true);
        const keypairName    = interaction.options.getString('keypair', true).trim();
        const keypairReceiver = interaction.options.getString('receiver_keypair')?.trim() ?? null;
        const mentionUser     = interaction.options.getUser('user') ?? null;

        const senderKp = await resolveSenderKeypair(interaction, userId, keypairName);
        if (!senderKp) return;

        const recipientResult = await resolveRecipientKeypair(interaction, userId, senderKp, keypairReceiver);
        if (!recipientResult) return;

        const { kp: recipientKp, isSelfEncrypt } = recipientResult;

        let payload;
        try {
            payload = buildEncryptedPayload(senderKp, recipientKp, content);
        } catch (err) {
            logger.error('encryptMessage failed:', err);
            return interactionHelper.ephemeralWithProcessing(interaction, { embeds: [embedBuilderFactory.create().setDescription('Encryption failed.')] });
        }

        await interaction.deleteReply();
        return interaction.channel.send({ embeds: [buildReplyEmbed(user, mentionUser, payload, isSelfEncrypt)] });
    },
};

/**
 * Resolve the sender's keypair by name. Returns null (after replying with
 * an error) if the keypair does not exist.
 */
async function resolveSenderKeypair(interaction, userId, keypairName) {
    const senderKp = await keypairService.getKeypairByName(userId, keypairName);
    if (!senderKp) {
        await interactionHelper.ephemeralWithProcessing(interaction, { embeds: [embedBuilderFactory.create().setDescription(`You don't have a keypair named \`${keypairName}\`.`)] });
        return null;
    }
    return senderKp;
}

async function resolveTargetKeypairId(interaction, userId, targetValue) {
    if (constantProvisioning.UUID_RE.test(targetValue)) return targetValue;

    const mapping = await keymappingService.getKeymappingByName(userId, targetValue);
    if (!mapping) {
        await interactionHelper.ephemeralWithProcessing(interaction, { embeds: [embedBuilderFactory.create().setDescription(`No keypair ID or keymapping named \`${targetValue}\` found.`)] });
        return null;
    }
    return mapping.keypair_id;
}

async function resolveRecipientKeypair(interaction, userId, senderKp, targetValue) {
    if (targetValue === null) {
        return { kp: senderKp, isSelfEncrypt: true };
    }

    const keypairId = await resolveTargetKeypairId(interaction, userId, targetValue);
    if (!keypairId) return null;

    const recipientKp = await keypairService.getKeypairById(keypairId);
    if (!recipientKp) {
        await interactionHelper.ephemeralWithProcessing(interaction, { embeds: [embedBuilderFactory.create().setDescription(`No keypair found with ID \`${keypairId}\`.`)] });
        return null;
    }
    if (recipientKp.user_id === userId) {
        await interactionHelper.ephemeralWithProcessing(interaction, { embeds: [embedBuilderFactory.create().setDescription('You cannot encrypt a message to your own keypair. Leave `target_keypair` empty to encrypt only for yourself.')] });
        return null;
    }
    return { kp: recipientKp, isSelfEncrypt: false };
}

function buildEncryptedPayload(senderKp, recipientKp, content) {
    const enc = cryptoService.encryptMessage(content, senderKp.public_key, recipientKp.public_key);
    return cryptoService.serializePayload(senderKp.id, recipientKp.id, enc);
}

function buildReplyEmbed(user, mentionUser, payload, isSelfEncrypt) {
    const avatarURL   = user.displayAvatarURL({ dynamic: true, size: 4096 });
    const description = mentionUser ? `${mentionUser}\n\n${payload}` : payload;

    const embed = embedBuilderFactory.create()
        .setAuthor({ name: user.displayName ?? user.username, iconURL: avatarURL })
        .setDescription(description);

    if (isSelfEncrypt) embed.setFooter({ text: 'One way encrypted.' });
    return embed;
}
