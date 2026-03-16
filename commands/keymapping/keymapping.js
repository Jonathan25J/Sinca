const { SlashCommandBuilder, MessageFlags, InteractionContextType } = require('discord.js');
const createCommand = require('./create');
const listCommand   = require('./list');
const removeCommand = require('./remove');
const renameCommand = require('./rename');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('keymapping')
        .setDescription('Map names to recipient keypair IDs')
        .setContexts(InteractionContextType.PrivateChannel, InteractionContextType.Guild)
        .addSubcommand(createCommand.data)
        .addSubcommand(listCommand.data)
        .addSubcommand(removeCommand.data)
        .addSubcommand(renameCommand.data),

    async execute(interaction) {
        const sub = interaction.options.getSubcommand();

        switch (sub) {
            case 'create': await createCommand.execute(interaction); break;
            case 'list':   await listCommand.execute(interaction);   break;
            case 'remove': await removeCommand.execute(interaction); break;
            case 'rename': await renameCommand.execute(interaction); break;
            default: await interaction.reply({ content: 'Unknown subcommand.', flags: MessageFlags.Ephemeral }); break;
        }
    },
};
