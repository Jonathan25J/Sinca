const { SlashCommandSubcommandBuilder, MessageFlags } = require('discord.js');
const channelmappingService = require('../../database/management/services/channelmappingService');
const embedBuilderFactory   = require('../../utils/factory/EmbedBuilderFactory');

module.exports = {
    /* Stryker disable all */
    data: new SlashCommandSubcommandBuilder()
        .setName('list')
        .setDescription('List your channel mappings'),
    /* Stryker restore all */

    /**
     * Lists all channel mappings belonging to the invoking user.
     *
     * @param {import('discord.js').ChatInputCommandInteraction} interaction
     */
    async execute(interaction) {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });

        const mappings = await channelmappingService.listChannelMappings(interaction.user.id);

        if (!mappings.length) {
            return interaction.editReply({
                embeds: [embedBuilderFactory.create().setDescription('You have no channel mappings yet. Use `/channelmapping create` to add one.')],
            });
        }

        const fields = mappings.map(m => ({
            name: `${m.name} — <#${m.channel_id}>${m.is_default ? ' (default)' : ''}`,
            value: [
                `Sender: ${m.sender_keypair_name}`,
                m.receiver_keypair_id
                    ? `Receiver: ${m.receiver_keypair_id}${m.receiver_keymapping_id ? ` (via keymapping ${m.receiver_keymapping_name})` : ''}`
                    : 'Receiver: none',
            ].join('\n'),
        }));

        return interaction.editReply({
            embeds: [embedBuilderFactory.create().setTitle('Your Channel Mappings').addFields(fields)],
        });
    },
};
