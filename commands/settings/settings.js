const { SlashCommandBuilder, MessageFlags, InteractionContextType } = require('discord.js');
const autoDecryptCommand = require('./autoDecrypt');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('settings')
        .setDescription('Manage your personal bot settings')
        .setContexts(InteractionContextType.PrivateChannel, InteractionContextType.Guild)
        .addSubcommand(autoDecryptCommand.data),

    async execute(interaction) {
        const sub = interaction.options.getSubcommand();

        switch (sub) {
            case 'auto-decrypt': await autoDecryptCommand.execute(interaction); break;
            default: await interaction.reply({ content: 'Unknown subcommand.', flags: MessageFlags.Ephemeral }); break;
        }
    },
};
