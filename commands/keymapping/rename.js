const { SlashCommandSubcommandBuilder, MessageFlags } = require('discord.js');
const keymappingService   = require('../../database/management/services/keymappingService');
const embedBuilderFactory = require('../../utils/factory/EmbedBuilderFactory');

module.exports = {
    data: new SlashCommandSubcommandBuilder()
        .setName('rename')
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
                .setTitle('Keymapping Renamed')
                .addFields(
                    { name: 'New name', value: newName, inline: true },
                )],
        });
    },
};
