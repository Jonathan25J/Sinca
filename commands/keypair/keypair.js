const { SlashCommandBuilder, MessageFlags, InteractionContextType } = require('discord.js');
const createCommand    = require('./create');
const listCommand      = require('./list');
const removeCommand    = require('./remove');
const editCommand      = require('./edit');
const shareCommand     = require('./share');
const importCommand    = require('./import');
const stopShareCommand = require('./stopShare');
const exportCommand    = require('./export');
const i18n             = require('../../utils/services/I18nService');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('keypair')
        .setDescription('Manage your encryption keypairs')
        .setContexts(InteractionContextType.PrivateChannel, InteractionContextType.Guild)
        .addSubcommand(createCommand.data)
        .addSubcommand(listCommand.data)
        .addSubcommand(removeCommand.data)
        .addSubcommand(editCommand.data)
        .addSubcommand(shareCommand.data)
        .addSubcommand(importCommand.data)
        .addSubcommand(stopShareCommand.data)
        .addSubcommand(exportCommand.data),

    async execute(interaction) {
        const sub = interaction.options.getSubcommand();

        switch (sub) {
            case 'create':     await createCommand.execute(interaction);    break;
            case 'list':       await listCommand.execute(interaction);      break;
            case 'remove':     await removeCommand.execute(interaction);    break;
            case 'edit':       await editCommand.execute(interaction);      break;
            case 'share':      await shareCommand.execute(interaction);     break;
            case 'import':     await importCommand.execute(interaction);    break;
            case 'stop-share': await stopShareCommand.execute(interaction); break;
            case 'export':     await exportCommand.execute(interaction);    break;
            default: await interaction.reply({ content: i18n.t('common.unknownSubcommand'), flags: MessageFlags.Ephemeral }); break;
        }
    },
};
