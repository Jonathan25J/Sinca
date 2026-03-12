const { SlashCommandSubcommandBuilder, MessageFlags } = require('discord.js');
const keypairService = require('../../database/management/services/keypairService');
const logger         = require('../../logger');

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
            return interaction.editReply('Failed to initialize your keypairs. Please try again.');
        }

        const keypairs = await keypairService.listKeypairs(userId);

        if (!keypairs.length) {
            return interaction.editReply('You have no keypairs yet.');
        }

        const lines = keypairs.map(kp => {
            const tags = [kp.is_default && '(default)', kp.is_daily && '(daily)']
                .filter(Boolean)
                .join(' ');
            return `• **${kp.name}** ${tags}\n  ID: \`${kp.id}\``;
        });

        return interaction.editReply(lines.join('\n'));
    },
};

