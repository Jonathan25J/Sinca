const { SlashCommandSubcommandBuilder, MessageFlags } = require('discord.js');
const keypairService    = require('../../database/management/services/keypairService');
const keymappingService = require('../../database/management/services/keymappingService');
const embedUtil         = require('../../utils/embedBuilder');
const logger            = require('../../logger');

module.exports = {
    data: new SlashCommandSubcommandBuilder()
        .setName('remove')
        .setDescription('Remove a keymapping by its name')
        .addStringOption(opt => opt
            .setName('name')
            .setDescription('Name (alias) of the keymapping to remove')
            .setRequired(true),
        ),

    async execute(interaction) {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });

        const userId = interaction.user.id;
        const name   = interaction.options.getString('name', true).trim();

        try {
            await keypairService.provisionUserKeypairs(userId);
        } catch (err) {
            logger.error('provisionUserKeypairs failed:', err);
            return interaction.editReply({ embeds: [embedUtil.create().setDescription('Failed to initialize your keypairs. Please try again.')] });
        }

        const result = await keymappingService.removeKeymapping(userId, name);
        return interaction.editReply({ embeds: [embedUtil.create().setDescription(result.success ? 'Keymapping removed.' : result.reason)] });
    },
};
