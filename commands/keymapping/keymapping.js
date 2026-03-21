const { SlashCommandBuilder, MessageFlags, InteractionContextType } = require('discord.js');
const createCommand = require('./create');
const listCommand   = require('./list');
const removeCommand = require('./remove');
const editCommand   = require('./edit');
const i18n          = require('../../utils/services/I18nService');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('keymapping')
        .setDescription('Map names to recipient keypair IDs')
        .setContexts(InteractionContextType.PrivateChannel, InteractionContextType.Guild)
        .addSubcommand(createCommand.data)
        .addSubcommand(listCommand.data)
        .addSubcommand(removeCommand.data)
        .addSubcommand(editCommand.data),

    async execute(interaction) {
        const sub = interaction.options.getSubcommand();
        switch (sub) {
            case 'create': await createCommand.execute(interaction); break;
            case 'list':   await listCommand.execute(interaction);   break;
            case 'remove': await removeCommand.execute(interaction); break;
            case 'edit':   await editCommand.execute(interaction);   break;
            default: await interaction.reply({ content: i18n.t('common.unknownSubcommand'), flags: MessageFlags.Ephemeral }); break;
        }
    },
};
