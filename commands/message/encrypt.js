const { SlashCommandSubcommandBuilder } = require('discord.js');
const keypairService = require('../../database/management/services/keypairService');
const cryptoUtil     = require('../../utils/crypto');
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
            .setDescription("ID of the recipient's keypair (from /keypair list)")
            .setRequired(true),
        ),

    async execute(interaction) {
        await interaction.deferReply();

        const userId      = interaction.user.id;
        const content     = interaction.options.getString('content',   true);
        const keypairName = interaction.options.getString('keypair',   true).trim();
        const targetId    = interaction.options.getString('target_id', true).trim();

        const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
        if (!UUID_RE.test(targetId)) {
            return interaction.editReply('Invalid keypair ID format.');
        }

        try {
            await keypairService.provisionUserKeypairs(userId);
        } catch (err) {
            logger.error('provisionUserKeypairs failed:', err);
            return interaction.editReply('Failed to initialize your keypairs.');
        }

        const senderKp = await keypairService.getKeypairByName(userId, keypairName);
        if (!senderKp) {
            return interaction.editReply(`You don't have a keypair named **${keypairName}**.`);
        }

        const recipientKp = await keypairService.getKeypairById(targetId);
        if (!recipientKp) {
            return interaction.editReply(`No keypair found with ID \`${targetId}\`.`);
        }

        if (recipientKp.user_id === userId) {
            return interaction.editReply('You cannot encrypt a message to your own keypair.');
        }

        try {
            const enc     = cryptoUtil.encryptMessage(content, senderKp.private_key_enc, recipientKp.public_key);
            const payload = cryptoUtil.serializePayload(senderKp.id, recipientKp.id, enc);
            return interaction.editReply(`\`\`\`\n${payload}\n\`\`\``);
        } catch (err) {
            logger.error('encryptMessage failed:', err);
            return interaction.editReply('Encryption failed.');
        }
    },
};

