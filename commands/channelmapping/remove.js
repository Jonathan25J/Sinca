const { SlashCommandSubcommandBuilder, MessageFlags } = require('discord.js');
const channelmappingService = require('../../database/management/services/channelmappingService');
const embedBuilderFactory   = require('../../utils/factory/EmbedBuilderFactory');

module.exports = {
    data: new SlashCommandSubcommandBuilder()
        .setName('remove')
        .setDescription('Remove the channel mapping for a channel')
        .addStringOption(opt => opt
            .setName('channel_id')
            .setDescription('Channel ID (defaults to the current channel)')
            .setRequired(false),
        ),

    /**
     * Removes the channel mapping for the given (or current) channel.
     *
     * @param {import('discord.js').ChatInputCommandInteraction} interaction
     */
    async execute(interaction) {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });

        const userId    = interaction.user.id;
        const channelId = interaction.options.getString('channel_id')?.trim() ?? interaction.channelId;

        const result = await channelmappingService.removeChannelMapping(userId, channelId);
        return interaction.editReply({
            embeds: [embedBuilderFactory.create().setDescription(result.success ? 'Channel mapping removed.' : result.reason)],
        });
    },
};
