const { SlashCommandSubcommandBuilder, MessageFlags } = require('discord.js');
const keypairService     = require('../../database/management/services/keypairService');
const embedBuilderFactory          = require('../../utils/factory/EmbedBuilderFactory');
const commandValidationHelper  = require('../../utils/helpers/CommandValidationHelper');
const i18n               = require('../../utils/services/I18nService');


module.exports = {
    /* Stryker disable all */
    data: new SlashCommandSubcommandBuilder()
        .setName('edit')
        .setDescription('Rename one of your keypairs')
        .addStringOption(opt => opt
            .setName('new_name')
            .setDescription('The new name for the keypair')
            .setRequired(true)
            .setMinLength(1)
            .setMaxLength(100),
        )
        .addStringOption(opt => opt
            .setName('name')
            .setDescription('Current name of the keypair to rename')
            .setRequired(false),
        )
        .addStringOption(opt => opt
            .setName('id')
            .setDescription('Current ID of the keypair to rename')
            .setRequired(false),
        ),
    /* Stryker restore all */

    /**
     * Renames one of the user's keypairs. Exactly one of name or id must be
     * provided to identify the keypair; new_name is always required.
     *
     * @param {import('discord.js').ChatInputCommandInteraction} interaction
     */
    async execute(interaction) {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });

        const userId  = interaction.user.id;
        const newName = interaction.options.getString('new_name', true).trim();
        const name    = interaction.options.getString('name')?.trim() ?? null;
        const id      = interaction.options.getString('id')?.trim()   ?? null;

        if (!await commandValidationHelper.validateNameOrId(interaction, name, id)) return;

        const result = await keypairService.renameKeypair(userId, { name, id }, newName);
        if (!result.success) {
            return interaction.editReply({ embeds: [embedBuilderFactory.create().setDescription(result.reason)] });
        }

        return interaction.editReply({
            embeds: [embedBuilderFactory.create()
                .setTitle(i18n.t('keypair.edit.title'))
                .addFields(
                    { name: i18n.t('common.fields.newName'), value: newName, inline: true },
                )],
        });
    },
};
