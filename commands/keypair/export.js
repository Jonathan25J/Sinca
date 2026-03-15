const { SlashCommandSubcommandBuilder, MessageFlags } = require('discord.js');
const nodeCrypto     = require('node:crypto');
const keypairService = require('../../database/management/services/keypairService');
const cryptoUtil     = require('../../utils/crypto');
const embedUtil      = require('../../utils/embedBuilder');
const logger         = require('../../logger');

module.exports = {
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

    async execute(interaction) {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });

        const userId = interaction.user.id;
        const name   = interaction.options.getString('name')?.trim() ?? null;
        const id     = interaction.options.getString('id')?.trim()   ?? null;

        if (!name && !id) {
            return interaction.editReply({ embeds: [embedUtil.create().setDescription('Provide either a `name` or an `id`.')] });
        }
        if (name && id) {
            return interaction.editReply({ embeds: [embedUtil.create().setDescription('Provide only one of `name` or `id`, not both.')] });
        }

        try {
            await keypairService.provisionUserKeypairs(userId);
        } catch (err) {
            logger.error('provisionUserKeypairs failed:', err);
            return interaction.editReply({ embeds: [embedUtil.create().setDescription('Failed to initialize your keypairs.')] });
        }

        const kp = await keypairService.exportKeypair(userId, { name, id });
        if (!kp) {
            return interaction.editReply({ embeds: [embedUtil.create().setDescription('Keypair not found.')] });
        }

        let privDer;
        try {
            privDer = cryptoUtil._decryptPrivateKey(kp.private_key_enc);
            const pubDer = Buffer.from(kp.public_key, 'base64');

            const publicPem  = nodeCrypto.createPublicKey({ key: pubDer,  format: 'der', type: 'spki'  })
                .export({ type: 'spki',  format: 'pem' });
            const privatePem = nodeCrypto.createPrivateKey({ key: privDer, format: 'der', type: 'pkcs8' })
                .export({ type: 'pkcs8', format: 'pem' });

            return interaction.editReply({
                embeds: [embedUtil.create()
                    .setTitle(`Export: ${kp.name}`)
                    .addFields(
                        { name: 'Public Key',  value: `\`\`\`\n${publicPem}\`\`\`` },
                        { name: 'Private Key', value: `\`\`\`\n${privatePem}\`\`\`` },
                    )],
            });
        } catch (err) {
            logger.error('exportKeypair failed:', err);
            return interaction.editReply({ embeds: [embedUtil.create().setDescription('Failed to export keypair.')] });
        } finally {
            if (privDer) privDer.fill(0);
        }
    },
};
