const { SlashCommandSubcommandBuilder, MessageFlags } = require('discord.js');
const keypairService = require('../../database/management/services/keypairService');
const logger         = require('../../logger');

module.exports = {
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

    async execute(interaction) {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });

        const userId = interaction.user.id;
        const name   = interaction.options.getString('name', true).trim();

        try {
            await keypairService.provisionUserKeypairs(userId);
        } catch (err) {
            logger.error('provisionUserKeypairs failed:', err);
            return interaction.editReply('Failed to initialize your keypairs. Please try again.');
        }

        try {
            const id = await keypairService.createKeypair(userId, name);
            return interaction.editReply(`Keypair **${name}** created.\nID: \`${id}\``);
        } catch (err) {
            if (err.code === '23505') {
                return interaction.editReply(`You already have a keypair named **${name}**.`);
            }
            if (err.message.includes('reserved keypair name')) {
                return interaction.editReply(err.message);
            }
            logger.error('createKeypair failed:', err);
            return interaction.editReply('Failed to create keypair.');
        }
    },
};

