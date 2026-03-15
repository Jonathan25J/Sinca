const { SlashCommandSubcommandBuilder, MessageFlags } = require('discord.js');
const keypairService = require('../../database/management/services/keypairService');
const embedUtil      = require('../../utils/embedBuilder');
const logger         = require('../../logger');

module.exports = {
    data: new SlashCommandSubcommandBuilder()
        .setName('share')
        .setDescription('Share a keypair so others can import it with a password')
        .addStringOption(opt => opt
            .setName('password')
            .setDescription('Password others must provide to import this keypair')
            .setRequired(true)
            .setMinLength(4)
            .setMaxLength(128),
        )
        .addStringOption(opt => opt
            .setName('name')
            .setDescription('Name of the keypair to share')
            .setRequired(false),
        )
        .addStringOption(opt => opt
            .setName('id')
            .setDescription('ID of the keypair to share')
            .setRequired(false),
        ),

    async execute(interaction) {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });

        const userId   = interaction.user.id;
        const name     = interaction.options.getString('name')?.trim() ?? null;
        const id       = interaction.options.getString('id')?.trim()   ?? null;
        const password = interaction.options.getString('password', true);

        if (!name && !id) {
            return interaction.editReply({ embeds: [embedUtil.create().setDescription('Provide either a `name` or an `id`.')] });
        }
        if (name && id) {
            return interaction.editReply({ embeds: [embedUtil.create().setDescription('Provide only one of `name` or `id`, not both.')] });
        }

        try {
            await keypairService.provisionUserKeypairs(userId);
        } catch (err) {
            logger.error('provisionUserKeypairs failed:', err);
            return interaction.editReply({ embeds: [embedUtil.create().setDescription('Failed to initialize your keypairs.')] });
        }

        const result = await keypairService.shareKeypair(userId, { name, id }, password);
        if (!result.success) {
            return interaction.editReply({ embeds: [embedUtil.create().setDescription(result.reason)] });
        }

        return interaction.editReply({
            embeds: [embedUtil.create()
                .setTitle('Keypair Shared')
                .setDescription(
                    `Your keypair is now shared. Others can import it using the ID below and the password you set.\n\n` +
                    `**ID:** \`${result.id}\`\n\n` +
                    `> Anyone with this ID and password will receive a full copy of your keypair, ` +
                    `including the private key. Only share with people you trust.`,
                )],
        });
    },
};
