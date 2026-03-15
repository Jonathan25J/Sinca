const { SlashCommandSubcommandBuilder, MessageFlags } = require('discord.js');
const keypairService = require('../../database/management/services/keypairService');
const embedUtil      = require('../../utils/embedBuilder');
const logger         = require('../../logger');

module.exports = {
    data: new SlashCommandSubcommandBuilder()
        .setName('edit')
        .setDescription('Rename one of your keypairs')
        .addStringOption(opt => opt
            .setName('new_name')
            .setDescription('The new name for the keypair')
            .setRequired(true)
            .setMinLength(1)
            .setMaxLength(100),
        )
        .addStringOption(opt => opt
            .setName('name')
            .setDescription('Current name of the keypair to rename')
            .setRequired(false),
        )
        .addStringOption(opt => opt
            .setName('id')
            .setDescription('Current ID of the keypair to rename')
            .setRequired(false),
        ),

    /**
     * Renames one of the user's keypairs. Exactly one of name or id must be
     * provided to identify the keypair; new_name is always required.
     *
     * @param {import('discord.js').ChatInputCommandInteraction} interaction
     */
    async execute(interaction) {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });

        const userId  = interaction.user.id;
        const newName = interaction.options.getString('new_name', true).trim();
        const name    = interaction.options.getString('name')?.trim() ?? null;
        const id      = interaction.options.getString('id')?.trim()   ?? null;

        if (!name && !id) {
            return interaction.editReply({ embeds: [embedUtil.create().setDescription('Provide either a `name` or an `id` to identify the keypair to rename.')] });
        }
        if (name && id) {
            return interaction.editReply({ embeds: [embedUtil.create().setDescription('Provide only one of `name` or `id`, not both.')] });
        }

        try {
            await keypairService.provisionUserKeypairs(userId);
        } catch (err) {
            logger.error('provisionUserKeypairs failed:', err);
            return interaction.editReply({ embeds: [embedUtil.create().setDescription('Failed to initialize your keypairs. Please try again.')] });
        }

        const result = await keypairService.renameKeypair(userId, { name, id }, newName);
        if (!result.success) {
            return interaction.editReply({ embeds: [embedUtil.create().setDescription(result.reason)] });
        }

        return interaction.editReply({
            embeds: [embedUtil.create()
                .setTitle('Keypair Renamed')
                .addFields(
                    { name: 'New name', value: newName, inline: true },
                )],
        });
    },
};
