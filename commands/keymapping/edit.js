const { SlashCommandSubcommandBuilder, MessageFlags } = require('discord.js');
const keymappingService   = require('../../database/management/services/keymappingService');
const embedBuilderFactory = require('../../utils/factory/EmbedBuilderFactory');
const i18n                = require('../../utils/services/I18nService');

module.exports = {
    /* Stryker disable all */
    data: new SlashCommandSubcommandBuilder()
        .setName('edit')
        .setDescription('Rename one of your keymappings')
        .addStringOption(opt => opt
            .setName('name')
            .setDescription('Current name of the keymapping to rename')
            .setRequired(true),
        )
        .addStringOption(opt => opt
            .setName('new_name')
            .setDescription('The new name for the keymapping')
            .setRequired(true)
            .setMinLength(1)
            .setMaxLength(100),
        ),
    /* Stryker restore all */

    /**
     * Renames one of the user's keymappings.
     *
     * @param {import('discord.js').ChatInputCommandInteraction} interaction
     */
    async execute(interaction) {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });

        const userId  = interaction.user.id;
        const name    = interaction.options.getString('name', true).trim();
        const newName = interaction.options.getString('new_name', true).trim();

        const result = await keymappingService.renameKeymapping(userId, name, newName);
        if (!result.success) {
            return interaction.editReply({ embeds: [embedBuilderFactory.create().setDescription(result.reason)] });
        }

        return interaction.editReply({
            embeds: [embedBuilderFactory.create()
                .setTitle(i18n.t('keymapping.edit.title'))
                .addFields(
                    { name: i18n.t('common.fields.newName'), value: newName, inline: true },
                )],
        });
    },
};
