const { SlashCommandSubcommandBuilder, MessageFlags } = require('discord.js');
const keypairService    = require('../../database/management/services/keypairService');
const keymappingService = require('../../database/management/services/keymappingService');
const embedUtil         = require('../../utils/embedBuilder');
const logger            = require('../../logger');

module.exports = {
    data: new SlashCommandSubcommandBuilder()
        .setName('list')
        .setDescription('List your keymappings'),

    async execute(interaction) {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });

        const userId = interaction.user.id;

        try {
            await keypairService.provisionUserKeypairs(userId);
        } catch (err) {
            logger.error('provisionUserKeypairs failed:', err);
            return interaction.editReply({ embeds: [embedUtil.create().setDescription('Failed to initialize your keypairs. Please try again.')] });
        }

        const mappings = await keymappingService.listKeymappings(userId);

        if (!mappings.length) {
            return interaction.editReply({ embeds: [embedUtil.create().setDescription('You have no keymappings yet. Use `/keymapping create` to add one.')] });
        }

        const fields = mappings.map(m => ({
            name: m.name,
            value: `\`${m.keypair_id}\``,
        }));

        return interaction.editReply({
            embeds: [embedUtil.create()
                .setTitle('Your Keymappings')
                .addFields(fields)],
        });
    },
};
