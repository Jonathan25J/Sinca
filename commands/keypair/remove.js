const { SlashCommandSubcommandBuilder, MessageFlags } = require('discord.js');
const keypairService = require('../../database/management/services/keypairService');
const logger         = require('../../logger');

module.exports = {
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

    async execute(interaction) {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });

        const userId = interaction.user.id;
        const name   = interaction.options.getString('name')?.trim() ?? null;
        const id     = interaction.options.getString('id')?.trim()   ?? null;

        try {
            await keypairService.provisionUserKeypairs(userId);
        } catch (err) {
            logger.error('provisionUserKeypairs failed:', err);
            return interaction.editReply('Failed to initialize your keypairs. Please try again.');
        }

        if (!name && !id) {
            return interaction.editReply('Provide either a **name** or an **ID** to remove.');
        }
        if (name && id) {
            return interaction.editReply('Provide only one of **name** or **ID**, not both.');
        }

        const result = await keypairService.removeKeypair(userId, { name, id });
        return interaction.editReply(result.success ? 'Keypair removed.' : result.reason);
    },
};

