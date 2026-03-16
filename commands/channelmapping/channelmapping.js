const { SlashCommandBuilder, MessageFlags, InteractionContextType } = require('discord.js');
const createCommand = require('./create');
const removeCommand = require('./remove');
const listCommand   = require('./list');
const editCommand   = require('./edit');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('channelmapping')
        .setDescription('Set default keypairs for a channel to simplify encryption')
        .setContexts(InteractionContextType.PrivateChannel, InteractionContextType.Guild)
        .addSubcommand(createCommand.data)
        .addSubcommand(removeCommand.data)
        .addSubcommand(listCommand.data)
        .addSubcommand(editCommand.data),

    async execute(interaction) {
        const sub = interaction.options.getSubcommand();

        switch (sub) {
            case 'create': await createCommand.execute(interaction); break;
            case 'remove': await removeCommand.execute(interaction); break;
            case 'list':   await listCommand.execute(interaction);   break;
            case 'edit':   await editCommand.execute(interaction);   break;
            default: await interaction.reply({ content: 'Unknown subcommand.', flags: MessageFlags.Ephemeral }); break;
        }
    },
};
