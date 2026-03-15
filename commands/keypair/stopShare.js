const { SlashCommandSubcommandBuilder, MessageFlags } = require('discord.js');
const keypairService = require('../../database/management/services/keypairService');
const embedUtil      = require('../../utils/embedBuilder');
const logger         = require('../../logger');

module.exports = {
    data: new SlashCommandSubcommandBuilder()
        .setName('stop-share')
        .setDescription('Stop sharing a keypair so it can no longer be imported')
        .addStringOption(opt => opt
            .setName('name')
            .setDescription('Name of the keypair to stop sharing')
            .setRequired(false),
        )
        .addStringOption(opt => opt
            .setName('id')
            .setDescription('ID of the keypair to stop sharing')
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

        const result = await keypairService.stopShareKeypair(userId, { name, id });
        return interaction.editReply({
            embeds: [embedUtil.create().setDescription(
                result.success ? 'Keypair is no longer shared.' : result.reason,
            )],
        });
    },
};
