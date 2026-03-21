const { SlashCommandBuilder, MessageFlags, InteractionContextType } = require('discord.js');

const encryptCommand = require('./encrypt');
const decryptCommand = require('./decrypt');
const i18n           = require('../../utils/services/I18nService');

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
            default: await interaction.reply({ content: i18n.t('common.unknownSubcommand'), flags: MessageFlags.Ephemeral }); break;
        }
    },
};
