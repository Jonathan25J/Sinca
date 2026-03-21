const { SlashCommandSubcommandBuilder, MessageFlags } = require('discord.js');
const nodeCrypto         = require('node:crypto');
const keypairService     = require('../../database/management/services/keypairService');
const cryptoService         = require('../../utils/services/CryptoService');
const embedBuilderFactory          = require('../../utils/factory/EmbedBuilderFactory');
const logger             = require('../../logger');
const commandValidationHelper  = require('../../utils/helpers/CommandValidationHelper');


module.exports = {
    /* Stryker disable all */
    data: new SlashCommandSubcommandBuilder()
        .setName('export')
        .setDescription('Export the raw public and private key of one of your keypairs (only visible to you)')
        .addStringOption(opt => opt
            .setName('name')
            .setDescription('Name of the keypair to export')
            .setRequired(false),
        )
        .addStringOption(opt => opt
            .setName('id')
            .setDescription('ID of the keypair to export')
            .setRequired(false),
        ),
    /* Stryker restore all */

    /**
     * Exports the raw PEM-encoded public and private key for a keypair.
     *
     * @param {import('discord.js').ChatInputCommandInteraction} interaction
     */
    async execute(interaction) {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });

        const userId = interaction.user.id;
        const name   = interaction.options.getString('name')?.trim() ?? null;
        const id     = interaction.options.getString('id')?.trim()   ?? null;

        if (!await commandValidationHelper.validateNameOrId(interaction, name, id)) return;

        const kp = await keypairService.exportKeypair(userId, { name, id });
        if (!kp) {
            return interaction.editReply({ embeds: [embedBuilderFactory.create().setDescription('Keypair not found.')] });
        }

        let privDer;
        try {
            privDer = cryptoService._decryptPrivateKey(kp.private_key_enc);
            const pubDer = Buffer.from(kp.public_key, 'base64');

            const publicPem  = nodeCrypto.createPublicKey({ key: pubDer,  format: 'der', type: 'spki'  })
                .export({ type: 'spki',  format: 'pem' });
            const privatePem = nodeCrypto.createPrivateKey({ key: privDer, format: 'der', type: 'pkcs8' })
                .export({ type: 'pkcs8', format: 'pem' });

            return interaction.editReply({
                embeds: [embedBuilderFactory.create()
                    .setTitle(`Export: ${kp.name}`)
                    .addFields(
                        { name: 'Public Key',  value: `\`\`\`\n${publicPem}\`\`\`` },
                        { name: 'Private Key', value: `\`\`\`\n${privatePem}\`\`\`` },
                    )],
            });
        } catch (err) {
            logger.error('exportKeypair failed:', err);
            return interaction.editReply({ embeds: [embedBuilderFactory.create().setDescription('Failed to export keypair.')] });
        } finally {
            if (privDer) privDer.fill(0);
        }
    },
};
