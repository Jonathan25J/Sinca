const { SlashCommandSubcommandBuilder, MessageFlags } = require('discord.js');
const keypairService = require('../../database/management/services/keypairService');
const embedBuilderFactory      = require('../../utils/factory/EmbedBuilderFactory');
const logger         = require('../../logger');
const i18n           = require('../../utils/services/I18nService');


module.exports = {
    /* Stryker disable all */
    data: new SlashCommandSubcommandBuilder()
        .setName('create')
        .setDescription('Generate a new named keypair')
        .addStringOption(opt => opt
            .setName('name')
            .setDescription('A unique name for this keypair')
            .setRequired(true)
            .setMinLength(1)
            .setMaxLength(100),
        ),
    /* Stryker restore all */

    /**
     * Creates a new named keypair for the invoking user.
     *
     * @param {import('discord.js').ChatInputCommandInteraction} interaction
     */
    async execute(interaction) {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });

        const userId = interaction.user.id;
        const name   = interaction.options.getString('name', true).trim();

        try {
            const id = await keypairService.createKeypair(userId, name);
            return interaction.editReply({
                embeds: [embedBuilderFactory.create()
                    .setTitle(i18n.t('keypair.create.title'))
                    .addFields(
                        { name: i18n.t('common.fields.name'), value: `${name}`, inline: true },
                        { name: i18n.t('common.fields.id'),   value: `${id}`,   inline: true },
                    )],
            });
        } catch (err) {
            if (err.code === '23505') {
                return interaction.editReply({ embeds: [embedBuilderFactory.create().setDescription(i18n.t('keypair.create.duplicateName', { name }))] });
            }
            if (err.code === 'RESERVED_NAME') {
                return interaction.editReply({ embeds: [embedBuilderFactory.create().setDescription(err.message)] });
            }
            logger.error('createKeypair failed:', err);
            return interaction.editReply({ embeds: [embedBuilderFactory.create().setDescription(i18n.t('keypair.create.failed'))] });
        }
    },
};

