const { SlashCommandSubcommandBuilder, MessageFlags } = require('discord.js');
const keypairService = require('../../database/management/services/keypairService');
const embedBuilderFactory = require('../../utils/factory/EmbedBuilderFactory');
const i18n           = require('../../utils/services/I18nService');


module.exports = {
    /* Stryker disable all */
    data: new SlashCommandSubcommandBuilder()
        .setName('list')
        .setDescription('List your keypairs (name and ID only)'),
    /* Stryker restore all */

    /**
     * Lists all keypairs belonging to the invoking user.
     *
     * @param {import('discord.js').ChatInputCommandInteraction} interaction
     */
    async execute(interaction) {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });

        const userId = interaction.user.id;
        const keypairs = await keypairService.listKeypairs(userId);

        if (!keypairs.length) {
            return interaction.editReply({ embeds: [embedBuilderFactory.create().setDescription(i18n.t('keypair.list.empty'))] });
        }

        const fields = keypairs.map(kp => {
            const tags = [];
            if (kp.is_default) tags.push(i18n.t('keypair.list.tagDefault'));
            if (kp.is_daily)   tags.push(i18n.t('keypair.list.tagDaily'));
            if (kp.is_shared)  tags.push(i18n.t('keypair.list.tagShared'));
            const tagStr = tags.length ? `  (${tags.join(', ')})` : '';
            return {
                name: `${kp.name}${tagStr}`,
                value: `${kp.id}`,
            };
        });

        return interaction.editReply({
            embeds: [embedBuilderFactory.create()
                .setTitle(i18n.t('keypair.list.title'))
                .addFields(fields)],
        });
    },
};

