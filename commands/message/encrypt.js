const { SlashCommandSubcommandBuilder } = require('discord.js');
const keypairService = require('../../database/management/services/keypairService');
const cryptoUtil     = require('../../utils/crypto');
const embedUtil      = require('../../utils/embedBuilder');
const logger         = require('../../logger');

const MAX_PLAINTEXT_LEN = 1200;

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
            .setName('target_id')
            .setDescription("ID of the recipient's keypair (leave empty to encrypt only for yourself)")
            .setRequired(false),
        )
        .addUserOption(opt => opt
            .setName('user')
            .setDescription('User to ping when the encrypted message is posted')
            .setRequired(false),
        ),

    async execute(interaction) {
        await interaction.deferReply();

        const user        = interaction.user;
        const userId      = user.id;
        const content     = interaction.options.getString('content', true);
        const keypairName = interaction.options.getString('keypair', true).trim();
        const targetId    = interaction.options.getString('target_id')?.trim() ?? null;
        const mentionUser = interaction.options.getUser('user') ?? null;

        const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
        if (targetId !== null && !UUID_RE.test(targetId)) {
            return interaction.editReply({ embeds: [embedUtil.create().setDescription('Invalid keypair ID format.')] });
        }

        try {
            await keypairService.provisionUserKeypairs(userId);
        } catch (err) {
            logger.error('provisionUserKeypairs failed:', err);
            return interaction.editReply({ embeds: [embedUtil.create().setDescription('Failed to initialize your keypairs.')] });
        }

        const senderKp = await keypairService.getKeypairByName(userId, keypairName);
        if (!senderKp) {
            return interaction.editReply({ embeds: [embedUtil.create().setDescription(`You don't have a keypair named \`${keypairName}\`.`)] });
        }

        let recipientKp;
        let isSelfEncrypt = false;

        if (targetId === null) {
            // No recipient specified — encrypt only for the sender (self-encryption).
            recipientKp   = senderKp;
            isSelfEncrypt = true;
        } else {
            recipientKp = await keypairService.getKeypairById(targetId);
            if (!recipientKp) {
                return interaction.editReply({ embeds: [embedUtil.create().setDescription(`No keypair found with ID \`${targetId}\`.`)] });
            }
            if (recipientKp.user_id === userId) {
                return interaction.editReply({ embeds: [embedUtil.create().setDescription('You cannot encrypt a message to your own keypair. Leave `target_id` empty to encrypt only for yourself.')] });
            }
        }

        let payload;
        try {
            const enc = cryptoUtil.encryptMessage(content, senderKp.private_key_enc, recipientKp.public_key);
            payload   = cryptoUtil.serializePayload(senderKp.id, recipientKp.id, enc);
        } catch (err) {
            logger.error('encryptMessage failed:', err);
            return interaction.editReply({ embeds: [embedUtil.create().setDescription('Encryption failed.')] });
        }

        const avatarURL = user.displayAvatarURL({ dynamic: true, size: 4096 });
        const embed = embedUtil.create()
            .setAuthor({ name: user.displayName ?? user.username, iconURL: avatarURL })
            .setDescription(`\`\`\`json\n${payload}\n\`\`\``);

        if (isSelfEncrypt) {
            embed.setFooter({ text: 'One way encrypted.' });
        }

        const replyOptions = { embeds: [embed] };
        if (mentionUser) replyOptions.content = `${mentionUser}`;

        return interaction.editReply(replyOptions);
    },
};

