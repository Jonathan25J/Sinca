const { SlashCommandSubcommandBuilder, MessageFlags } = require('discord.js');
const userService         = require('../../database/management/services/userService');
const embedBuilderFactory = require('../../utils/factory/EmbedBuilderFactory');

module.exports = {
    /* Stryker disable all */
    data: new SlashCommandSubcommandBuilder()
        .setName('auto-decrypt')
        .setDescription('Toggle automatic keypair resolution when decrypting messages via context menu')
        .addBooleanOption(opt => opt
            .setName('enabled')
            .setDescription('Enable or disable auto-decrypt')
            .setRequired(true),
        ),
    /* Stryker restore all */

    /**
     * Enables or disables the auto-decrypt setting for the invoking user.
     * When enabled, the "Decrypt Message" context menu command will skip the
     * keypair modal and automatically resolve the correct keypair.
     *
     * @param {import('discord.js').ChatInputCommandInteraction} interaction
     */
    async execute(interaction) {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });

        const userId  = interaction.user.id;
        const enabled = interaction.options.getBoolean('enabled', true);

        await userService.setAutoDecrypt(userId, enabled);

        return interaction.editReply({
            embeds: [embedBuilderFactory.create()
                .setTitle('Settings Updated')
                .setDescription(`Auto-decrypt is now **${enabled ? 'enabled' : 'disabled'}**.`)],
        });
    },
};
