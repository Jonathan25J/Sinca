const { SlashCommandSubcommandBuilder } = require('discord.js');
const keypairService    = require('../../database/management/services/keypairService');
const keymappingService = require('../../database/management/services/keymappingService');
const cryptoUtil        = require('../../utils/crypto');
const embedUtil         = require('../../utils/embedBuilder');
const logger            = require('../../logger');
const interactionHelper = require('../../utils/interactionHelper');

const MAX_PLAINTEXT_LEN = 1200;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

module.exports = {
    data: new SlashCommandSubcommandBuilder()
        .setName('encrypt')
        .setDescription('Encrypt a message with your keypair so another user can decrypt it')
        .addStringOption(opt => opt
            .setName('content')
            .setDescription('The plaintext message to encrypt')
            .setRequired(true)
            .setMaxLength(MAX_PLAINTEXT_LEN),
        )
        .addStringOption(opt => opt
            .setName('keypair')
            .setDescription('Name of your keypair to encrypt with')
            .setRequired(true),
        )
        .addStringOption(opt => opt
            .setName('target_keypair')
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
        const keypairName = interaction.options.getString('keypair', true).trim();
        const targetValue = interaction.options.getString('target_keypair')?.trim() ?? null;
        const mentionUser = interaction.options.getUser('user') ?? null;

        const senderKp = await resolveSenderKeypair(interaction, userId, keypairName);
        if (!senderKp) return;

        const recipientResult = await resolveRecipientKeypair(interaction, userId, senderKp, targetValue);
        if (!recipientResult) return;

        const { kp: recipientKp, isSelfEncrypt } = recipientResult;

        let payload;
        try {
            payload = buildEncryptedPayload(senderKp, recipientKp, content);
        } catch (err) {
            logger.error('encryptMessage failed:', err);
            return interactionHelper.ephemeralWithProcessing(interaction, { embeds: [embedUtil.create().setDescription('Encryption failed.')] });
        }

        return interaction.editReply({ embeds: [buildReplyEmbed(user, mentionUser, payload, isSelfEncrypt)] });
    },
};

async function resolveSenderKeypair(interaction, userId, keypairName) {
    try {
        await keypairService.provisionUserKeypairs(userId);
    } catch (err) {
        logger.error('provisionUserKeypairs failed:', err);
        await interactionHelper.ephemeralWithProcessing(interaction, { embeds: [embedUtil.create().setDescription('Failed to initialize your keypairs.')] });
        return null;
    }

    const senderKp = await keypairService.getKeypairByName(userId, keypairName);
    if (!senderKp) {
        await interactionHelper.ephemeralWithProcessing(interaction, { embeds: [embedUtil.create().setDescription(`You don't have a keypair named \`${keypairName}\`.`)] });
        return null;
    }
    return senderKp ?? null;
}

async function resolveTargetKeypairId(interaction, userId, targetValue) {
    if (UUID_RE.test(targetValue)) return targetValue;

    const mapping = await keymappingService.getKeymappingByName(userId, targetValue);
    if (!mapping) {
        await interactionHelper.ephemeralWithProcessing(interaction, { embeds: [embedUtil.create().setDescription(`No keypair ID or keymapping named \`${targetValue}\` found.`)] });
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
        await interactionHelper.ephemeralWithProcessing(interaction, { embeds: [embedUtil.create().setDescription(`No keypair found with ID \`${keypairId}\`.`)] });
        return null;
    }
    if (recipientKp.user_id === userId) {
        await interactionHelper.ephemeralWithProcessing(interaction, { embeds: [embedUtil.create().setDescription('You cannot encrypt a message to your own keypair. Leave `target_keypair` empty to encrypt only for yourself.')] });
        return null;
    }
    return { kp: recipientKp, isSelfEncrypt: false };
}

function buildEncryptedPayload(senderKp, recipientKp, content) {
    const enc = cryptoUtil.encryptMessage(content, senderKp.public_key, recipientKp.public_key);
    return cryptoUtil.serializePayload(senderKp.id, recipientKp.id, enc);
}

function buildReplyEmbed(user, mentionUser, payload, isSelfEncrypt) {
    const avatarURL   = user.displayAvatarURL({ dynamic: true, size: 4096 });
    const description = mentionUser ? `${mentionUser}\n\n${payload}` : payload;

    const embed = embedUtil.create()
        .setAuthor({ name: user.displayName ?? user.username, iconURL: avatarURL })
        .setDescription(description);

    if (isSelfEncrypt) embed.setFooter({ text: 'One way encrypted.' });
    return embed;
}
