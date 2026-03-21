const { SlashCommandBuilder, MessageFlags, InteractionContextType } = require('discord.js');
const autoDecryptCommand = require('./autoDecrypt');
const i18n               = require('../../utils/services/I18nService');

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
            default: await interaction.reply({ content: i18n.t('common.unknownSubcommand'), flags: MessageFlags.Ephemeral }); break;
        }
    },
};
