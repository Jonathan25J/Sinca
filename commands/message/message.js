const { SlashCommandBuilder, MessageFlags, InteractionContextType } = require('discord.js');

const encryptCommand = require('./encrypt');
const decryptCommand = require('./decrypt');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('message')
        .setDescription('Send and decrypt E2EE messages')
        .setContexts(InteractionContextType.PrivateChannel, InteractionContextType.Guild)
        .addSubcommand(encryptCommand.data)
        .addSubcommand(decryptCommand.data),

    async execute(interaction) {
        const sub = interaction.options.getSubcommand();

        switch (sub) {
            case 'encrypt': await encryptCommand.execute(interaction); break;
            case 'decrypt': await decryptCommand.execute(interaction); break;
            default: await interaction.reply({ content: 'Unknown subcommand.', flags: MessageFlags.Ephemeral }); break;
        }
    },
};
