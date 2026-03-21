const { SlashCommandSubcommandBuilder, MessageFlags } = require('discord.js');
const keypairService     = require('../../database/management/services/keypairService');
const embedBuilderFactory          = require('../../utils/factory/EmbedBuilderFactory');
const commandValidationHelper  = require('../../utils/helpers/CommandValidationHelper');
const i18n               = require('../../utils/services/I18nService');


module.exports = {
    /* Stryker disable all */
    data: new SlashCommandSubcommandBuilder()
        .setName('remove')
        .setDescription('Remove a keypair by its name or ID')
        .addStringOption(opt => opt
            .setName('name')
            .setDescription('Name of the keypair to remove')
            .setRequired(false),
        )
        .addStringOption(opt => opt
            .setName('id')
            .setDescription('ID of the keypair to remove')
            .setRequired(false),
        ),
    /* Stryker restore all */

    /**
     * Removes a keypair identified by name or ID.
     *
     * @param {import('discord.js').ChatInputCommandInteraction} interaction
     */
    async execute(interaction) {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });

        const userId = interaction.user.id;
        const name   = interaction.options.getString('name')?.trim() ?? null;
        const id     = interaction.options.getString('id')?.trim()   ?? null;

        if (!await commandValidationHelper.validateNameOrId(interaction, name, id)) return;

        const result = await keypairService.removeKeypair(userId, { name, id });
        return interaction.editReply({ embeds: [embedBuilderFactory.create().setDescription(result.success ? i18n.t('keypair.remove.success') : result.reason)] });
    },
};

