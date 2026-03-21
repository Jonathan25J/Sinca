const { SlashCommandSubcommandBuilder, MessageFlags } = require('discord.js');
const keypairService = require('../../database/management/services/keypairService');
const embedBuilderFactory      = require('../../utils/factory/EmbedBuilderFactory');
const constantProvisioning      = require('../../utils/provisioning/ConstantProvisioning');
const i18n           = require('../../utils/services/I18nService');


module.exports = {
    /* Stryker disable all */
    data: new SlashCommandSubcommandBuilder()
        .setName('import')
        .setDescription('Import a shared keypair by its ID and password')
        .addStringOption(opt => opt
            .setName('id')
            .setDescription('ID of the shared keypair to import')
            .setRequired(true),
        )
        .addStringOption(opt => opt
            .setName('password')
            .setDescription('Password set by the keypair owner')
            .setRequired(true),
        )
        .addStringOption(opt => opt
            .setName('name')
            .setDescription('Name to give the imported keypair (optional, defaults to imported-XXXXXXXX)')
            .setRequired(false)
            .setMaxLength(100),
        ),
    /* Stryker restore all */

    /**
     * Imports a shared keypair by its UUID and password.
     *
     * @param {import('discord.js').ChatInputCommandInteraction} interaction
     */
    async execute(interaction) {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });

        const userId   = interaction.user.id;
        const id       = interaction.options.getString('id', true).trim();
        const password = interaction.options.getString('password', true);
        const name     = interaction.options.getString('name')?.trim() ?? null;

        if (!constantProvisioning.UUID_RE.test(id)) {
            return interaction.editReply({ embeds: [embedBuilderFactory.create().setDescription(i18n.t('common.errors.invalidKeypairIdFormat'))] });
        }

        const result = await keypairService.importKeypair(userId, id, password, name);
        if (!result.success) {
            return interaction.editReply({ embeds: [embedBuilderFactory.create().setDescription(result.reason)] });
        }

        return interaction.editReply({
            embeds: [embedBuilderFactory.create()
                .setTitle(i18n.t('keypair.import.title'))
                .addFields(
                    { name: i18n.t('common.fields.name'), value: `${result.name}`, inline: true },
                    { name: i18n.t('common.fields.id'),   value: `${result.id}`,   inline: true },
                )],
        });
    },
};
