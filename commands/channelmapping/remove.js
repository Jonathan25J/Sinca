const { SlashCommandSubcommandBuilder, MessageFlags } = require('discord.js');
const channelmappingService = require('../../database/management/services/channelmappingService');
const embedBuilderFactory   = require('../../utils/factory/EmbedBuilderFactory');
const i18n                  = require('../../utils/services/I18nService');

module.exports = {
    /* Stryker disable all */
    data: new SlashCommandSubcommandBuilder()
        .setName('remove')
        .setDescription('Remove a channel mapping')
        .addStringOption(opt => opt
            .setName('name')
            .setDescription('Name of the channel mapping to remove')
            .setRequired(true)
            .setMinLength(1)
            .setMaxLength(100),
        ),
    /* Stryker restore all */

    /**
     * Removes a channel mapping by name. If the removed mapping was the
     * default, the oldest remaining mapping for the channel is promoted.
     *
     * @param {import('discord.js').ChatInputCommandInteraction} interaction
     */
    async execute(interaction) {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });

        const userId = interaction.user.id;
        const name   = interaction.options.getString('name', true).trim();

        const result = await channelmappingService.removeChannelMapping(userId, name);
        return interaction.editReply({
            embeds: [embedBuilderFactory.create().setDescription(result.success ? i18n.t('channelmapping.remove.success') : result.reason)],
        });
    },
};
