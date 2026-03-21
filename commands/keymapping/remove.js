const { SlashCommandSubcommandBuilder, MessageFlags } = require('discord.js');
const keymappingService = require('../../database/management/services/keymappingService');
const embedBuilderFactory         = require('../../utils/factory/EmbedBuilderFactory');
const i18n              = require('../../utils/services/I18nService');

module.exports = {
    /* Stryker disable all */
    data: new SlashCommandSubcommandBuilder()
        .setName('remove')
        .setDescription('Remove a keymapping by its name')
        .addStringOption(opt => opt
            .setName('name')
            .setDescription('Name (alias) of the keymapping to remove')
            .setRequired(true),
        ),
    /* Stryker restore all */

    /**
     * Removes a keymapping by its alias name.
     *
     * @param {import('discord.js').ChatInputCommandInteraction} interaction
     */
    async execute(interaction) {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });

        const userId = interaction.user.id;
        const name   = interaction.options.getString('name', true).trim();

        const result = await keymappingService.removeKeymapping(userId, name);
        return interaction.editReply({ embeds: [embedBuilderFactory.create().setDescription(result.success ? i18n.t('keymapping.remove.success') : result.reason)] });
    },
};
