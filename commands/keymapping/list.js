const { SlashCommandSubcommandBuilder, MessageFlags } = require('discord.js');
const keymappingService = require('../../database/management/services/keymappingService');
const embedBuilderFactory         = require('../../utils/factory/EmbedBuilderFactory');
const i18n              = require('../../utils/services/I18nService');

module.exports = {
    /* Stryker disable all */
    data: new SlashCommandSubcommandBuilder()
        .setName('list')
        .setDescription('List your keymappings'),
    /* Stryker restore all */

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
            return interaction.editReply({ embeds: [embedBuilderFactory.create().setDescription(i18n.t('keymapping.list.empty'))] });
        }

        const fields = mappings.map(m => ({
            name: m.name,
            value: `${m.keypair_id}`,
        }));

        return interaction.editReply({
            embeds: [embedBuilderFactory.create()
                .setTitle(i18n.t('keymapping.list.title'))
                .addFields(fields)],
        });
    },
};
