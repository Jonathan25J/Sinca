const { SlashCommandSubcommandBuilder, MessageFlags } = require('discord.js');
const keypairService = require('../../database/management/services/keypairService');
const cryptoUtil     = require('../../utils/crypto');
const embedUtil      = require('../../utils/embedBuilder');
const logger         = require('../../logger');

module.exports = {
    data: new SlashCommandSubcommandBuilder()
        .setName('decrypt')
        .setDescription('Decrypt an encrypted message (only you will see the result)')
        .addStringOption(opt => opt
            .setName('content')
            .setDescription('The encrypted message string')
            .setRequired(true),
        )
        .addStringOption(opt => opt
            .setName('keypair')
            .setDescription('Name of your keypair to decrypt with')
            .setRequired(true),
        ),

    async execute(interaction) {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });

        const userId      = interaction.user.id;
        const content     = interaction.options.getString('content', true).trim();
        const keypairName = interaction.options.getString('keypair', true).trim();

        let parsed;
        try {
            parsed = cryptoUtil.deserializePayload(content);
        } catch {
            return interaction.editReply({ embeds: [embedUtil.create().setDescription('Invalid encrypted message format.')] });
        }

        try {
            await keypairService.provisionUserKeypairs(userId);
        } catch (err) {
            logger.error('provisionUserKeypairs failed:', err);
            return interaction.editReply({ embeds: [embedUtil.create().setDescription('Failed to initialize your keypairs.')] });
        }

        const ownKp = await keypairService.getKeypairByName(userId, keypairName);
        if (!ownKp) {
            return interaction.editReply({ embeds: [embedUtil.create().setDescription(`You don't have a keypair named \`${keypairName}\`.`)] });
        }

        const isRecipient = parsed.r === ownKp.id || (ownKp.share_id && parsed.r === ownKp.share_id);
        const isSender    = parsed.s === ownKp.id;

        if (!isRecipient && !isSender) {
            return interaction.editReply({ embeds: [embedUtil.create().setDescription(`This message was not encrypted for the \`${keypairName}\` keypair.`)] });
        }

        const otherKpId = isRecipient ? parsed.s : parsed.r;
        const otherKp   = await keypairService.getKeypairById(otherKpId);
        if (!otherKp) {
            return interaction.editReply({ embeds: [embedUtil.create().setDescription("The other party's keypair no longer exists.")] });
        }

        try {
            const plaintext = cryptoUtil.decryptMessage(
                parsed,
                ownKp.private_key_enc,
                !isRecipient,
            );
            return interaction.editReply({ embeds: [embedUtil.create().setTitle('Decrypted Message').setDescription(plaintext)] });
        } catch {
            return interaction.editReply({ embeds: [embedUtil.create().setDescription(
                'Decryption failed. The message may have been tampered with or the wrong keypair was used.',
            )] });
        }
    },
};
