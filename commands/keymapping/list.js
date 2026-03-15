const { SlashCommandSubcommandBuilder, MessageFlags } = require('discord.js');
const keymappingService = require('../../database/management/services/keymappingService');
const embedBuilderFactory         = require('../../utils/factory/EmbedBuilderFactory');

module.exports = {
    data: new SlashCommandSubcommandBuilder()
        .setName('list')
        .setDescription('List your keymappings'),

    /**
     * Lists all keymappings belonging to the invoking user.
     *
     * @param {import('discord.js').ChatInputCommandInteraction} interaction
     */
    async execute(interaction) {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });

        const userId = interaction.user.id;
        const mappings = await keymappingService.listKeymappings(userId);

        if (!mappings.length) {
            return interaction.editReply({ embeds: [embedBuilderFactory.create().setDescription('You have no keymappings yet. Use `/keymapping create` to add one.')] });
        }

        const fields = mappings.map(m => ({
            name: m.name,
            value: `${m.keypair_id}`,
        }));

        return interaction.editReply({
            embeds: [embedBuilderFactory.create()
                .setTitle('Your Keymappings')
                .addFields(fields)],
        });
    },
};
