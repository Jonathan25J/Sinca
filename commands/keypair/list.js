const { SlashCommandSubcommandBuilder, MessageFlags } = require('discord.js');
const keypairService = require('../../database/management/services/keypairService');
const embedBuilderFactory = require('../../utils/factory/EmbedBuilderFactory');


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
            return interaction.editReply({ embeds: [embedBuilderFactory.create().setDescription('You have no keypairs yet.')] });
        }

        const fields = keypairs.map(kp => {
            const tags = [];
            if (kp.is_default) tags.push('default');
            if (kp.is_daily)   tags.push('daily');
            if (kp.is_shared)  tags.push('shared');
            const tagStr = tags.length ? `  (${tags.join(', ')})` : '';
            return {
                name: `${kp.name}${tagStr}`,
                value: `${kp.id}`,
            };
        });

        return interaction.editReply({
            embeds: [embedBuilderFactory.create()
                .setTitle('Your Keypairs')
                .addFields(fields)],
        });
    },
};

