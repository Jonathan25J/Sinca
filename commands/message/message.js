const { SlashCommandBuilder, MessageFlags } = require('discord.js');

const sendCommand    = require('./send');
const decryptCommand = require('./decrypt');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('message')
        .setDescription('Send and decrypt E2EE messages')
        .addSubcommand(sendCommand.data)
        .addSubcommand(decryptCommand.data),

    async execute(interaction) {
        const sub = interaction.options.getSubcommand();

        switch (sub) {
            case 'send':    await sendCommand.execute(interaction);    break;
            case 'decrypt': await decryptCommand.execute(interaction); break;
            default: await interaction.reply({ content: 'Unknown subcommand.', flags: MessageFlags.Ephemeral }); break;
        }
    },
};
