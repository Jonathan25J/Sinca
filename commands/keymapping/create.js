const { SlashCommandSubcommandBuilder, MessageFlags } = require('discord.js');
const keypairService    = require('../../database/management/services/keypairService');
const keymappingService = require('../../database/management/services/keymappingService');
const embedBuilderFactory         = require('../../utils/factory/EmbedBuilderFactory');
const logger            = require('../../logger');
const constantProvisioning         = require('../../utils/provisioning/ConstantProvisioning');
const i18n              = require('../../utils/services/I18nService');

module.exports = {
    /* Stryker disable all */
    data: new SlashCommandSubcommandBuilder()
        .setName('create')
        .setDescription('Map a name to a recipient keypair ID')
        .addStringOption(opt => opt
            .setName('name')
            .setDescription('An alias for the keypair')
            .setRequired(true)
            .setMinLength(1)
            .setMaxLength(100),
        )
        .addStringOption(opt => opt
            .setName('keypair_id')
            .setDescription("The recipient's keypair ID to map this name to")
            .setRequired(true),
        ),
    /* Stryker restore all */

    /**
     * Creates a keymapping that aliases a name to a recipient keypair ID.
     *
     * @param {import('discord.js').ChatInputCommandInteraction} interaction
     */
    async execute(interaction) {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });

        const userId    = interaction.user.id;
        const name      = interaction.options.getString('name', true).trim();
        const keypairId = interaction.options.getString('keypair_id', true).trim();

        if (!constantProvisioning.UUID_RE.test(keypairId)) {
            return interaction.editReply({ embeds: [embedBuilderFactory.create().setDescription(i18n.t('common.errors.invalidKeypairIdFormat'))] });
        }

        const targetKp = await keypairService.getKeypairById(keypairId);
        if (!targetKp) {
            return interaction.editReply({ embeds: [embedBuilderFactory.create().setDescription(i18n.t('common.errors.keypairNotFoundById', { id: keypairId }))] });
        }

        if (targetKp.user_id === userId) {
            return interaction.editReply({ embeds: [embedBuilderFactory.create().setDescription(i18n.t('keymapping.create.cannotMapOwn'))] });
        }


        try {
            await keymappingService.createKeymapping(userId, name, keypairId);
            return interaction.editReply({
                embeds: [embedBuilderFactory.create()
                    .setTitle(i18n.t('keymapping.create.title'))
                    .addFields(
                        { name: i18n.t('common.fields.name'), value: `${name}`, inline: true },
                        { name: i18n.t('common.fields.keypairId'), value: `${keypairId}`, inline: true },
                    )],
            });
        } catch (err) {
            if (err.code === '23505') {
                return interaction.editReply({ embeds: [embedBuilderFactory.create().setDescription(i18n.t('keymapping.create.duplicateName', { name }))] });
            }
            logger.error('createKeymapping failed:', err);
            return interaction.editReply({ embeds: [embedBuilderFactory.create().setDescription(i18n.t('keymapping.create.failed'))] });
        }
    },
};
