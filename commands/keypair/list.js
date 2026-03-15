const { SlashCommandSubcommandBuilder, MessageFlags } = require('discord.js');
const keypairService = require('../../database/management/services/keypairService');
const embedUtil = require('../../utils/embedBuilder');
const logger = require('../../logger');

module.exports = {
    data: new SlashCommandSubcommandBuilder()
        .setName('list')
        .setDescription('List your keypairs (name and ID only)'),

    async execute(interaction) {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });

        const userId = interaction.user.id;

        try {
            await keypairService.provisionUserKeypairs(userId);
        } catch (err) {
            logger.error('provisionUserKeypairs failed:', err);
            return interaction.editReply({ embeds: [embedUtil.create().setDescription('Failed to initialize your keypairs. Please try again.')] });
        }

        const keypairs = await keypairService.listKeypairs(userId);

        if (!keypairs.length) {
            return interaction.editReply({ embeds: [embedUtil.create().setDescription('You have no keypairs yet.')] });
        }

        const fields = keypairs.map(kp => {
            const tags = [];
            if (kp.is_default || kp.is_daily) tags.push('default');
            if (kp.is_shared) tags.push('shared');
            const tagStr = tags.length ? `  (${tags.join(', ')})` : '';
            return {
                name: `${kp.name}${tagStr}`,
                value: `${kp.id}`,
            };
        });

        return interaction.editReply({
            embeds: [embedUtil.create()
                .setTitle('Your Keypairs')
                .addFields(fields)],
        });
    },
};

