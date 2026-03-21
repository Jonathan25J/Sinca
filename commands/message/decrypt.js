const { SlashCommandSubcommandBuilder, MessageFlags } = require('discord.js');
const keypairService = require('../../database/management/services/keypairService');
const cryptoService     = require('../../utils/services/CryptoService');
const embedBuilderFactory      = require('../../utils/factory/EmbedBuilderFactory');
const i18n             = require('../../utils/services/I18nService');


module.exports = {
    /* Stryker disable all */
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
    /* Stryker restore all */

    /**
     * Decrypts an encrypted message payload using the named keypair.
     *
     * @param {import('discord.js').ChatInputCommandInteraction} interaction
     */
    async execute(interaction) {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });

        const userId      = interaction.user.id;
        const content     = interaction.options.getString('content', true).trim();
        const keypairName = interaction.options.getString('keypair', true).trim();

        let parsed;
        try {
            parsed = cryptoService.deserializePayload(content);
        } catch {
            return interaction.editReply({ embeds: [embedBuilderFactory.create().setDescription(i18n.t('common.errors.invalidEncryptedFormat'))] });
        }

        const ownKp = await keypairService.getKeypairByName(userId, keypairName);
        if (!ownKp) {
            return interaction.editReply({ embeds: [embedBuilderFactory.create().setDescription(i18n.t('common.errors.keypairNotFoundByName', { name: keypairName }))] });
        }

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
            return interaction.editReply({ embeds: [embedBuilderFactory.create().setDescription(i18n.t('message.decrypt.notEncryptedFor', { name: keypairName }))] });
        }

        const otherKp = isRecipient ? senderKp : recipientKp; // Maybe removed in the future
        if (!otherKp) {
            return interaction.editReply({ embeds: [embedBuilderFactory.create().setDescription(i18n.t('message.decrypt.otherPartyMissing'))] });
        }

        try {
            const plaintext = cryptoService.decryptMessage(
                parsed,
                ownKp.private_key_enc,
                !isRecipient,
                senderKp.signing_public_key,
            );
            return interaction.editReply({ embeds: [embedBuilderFactory.create().setTitle(i18n.t('message.decrypt.title')).setDescription(plaintext)] });
        } catch {
            return interaction.editReply({ embeds: [embedBuilderFactory.create().setDescription(
                i18n.t('message.decrypt.failed'),
            )] });
        }
    },
};
