const { SlashCommandSubcommandBuilder, MessageFlags } = require('discord.js');
const keypairService = require('../../database/management/services/keypairService');
const embedUtil      = require('../../utils/embedBuilder');
const logger         = require('../../logger');
const constants      = require('../../utils/constants');

module.exports = {
    data: new SlashCommandSubcommandBuilder()
        .setName('import')
        .setDescription('Import a shared keypair by its ID and password')
        .addStringOption(opt => opt
            .setName('id')
            .setDescription('ID of the shared keypair to import')
            .setRequired(true),
        )
        .addStringOption(opt => opt
            .setName('password')
            .setDescription('Password set by the keypair owner')
            .setRequired(true),
        )
        .addStringOption(opt => opt
            .setName('name')
            .setDescription('Name to give the imported keypair (optional, defaults to imported-XXXXXXXX)')
            .setRequired(false)
            .setMaxLength(100),
        ),

    async execute(interaction) {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });

        const userId   = interaction.user.id;
        const id       = interaction.options.getString('id', true).trim();
        const password = interaction.options.getString('password', true);
        const name     = interaction.options.getString('name')?.trim() ?? null;

        if (!constants.UUID_RE.test(id)) {
            return interaction.editReply({ embeds: [embedUtil.create().setDescription('Invalid keypair ID format.')] });
        }

        try {
            await keypairService.provisionUserKeypairs(userId);
        } catch (err) {
            logger.error('provisionUserKeypairs failed:', err);
            return interaction.editReply({ embeds: [embedUtil.create().setDescription('Failed to initialize your keypairs.')] });
        }

        const result = await keypairService.importKeypair(userId, id, password, name);
        if (!result.success) {
            return interaction.editReply({ embeds: [embedUtil.create().setDescription(result.reason)] });
        }

        return interaction.editReply({
            embeds: [embedUtil.create()
                .setTitle('Keypair Imported')
                .addFields(
                    { name: 'Name', value: `${result.name}`, inline: true },
                    { name: 'ID',   value: `${result.id}`,   inline: true },
                )],
        });
    },
};
