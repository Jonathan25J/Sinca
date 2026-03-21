const { SlashCommandSubcommandBuilder, MessageFlags } = require('discord.js');
const keypairService          = require('../../database/management/services/keypairService');
const keymappingService       = require('../../database/management/services/keymappingService');
const channelmappingService   = require('../../database/management/services/channelmappingService');
const embedBuilderFactory     = require('../../utils/factory/EmbedBuilderFactory');
const constantProvisioning    = require('../../utils/provisioning/ConstantProvisioning');

module.exports = {
    /* Stryker disable all */
    data: new SlashCommandSubcommandBuilder()
        .setName('create')
        .setDescription('Set default keypairs for a channel')
        .addStringOption(opt => opt
            .setName('name')
            .setDescription('A name for this channel mapping')
            .setRequired(true)
            .setMinLength(1)
            .setMaxLength(100),
        )
        .addStringOption(opt => opt
            .setName('sender')
            .setDescription('Your keypair name or ID to use as the sender')
            .setRequired(true),
        )
        .addStringOption(opt => opt
            .setName('channel_id')
            .setDescription('Channel ID (defaults to the current channel)')
            .setRequired(false),
        )
        .addStringOption(opt => opt
            .setName('receiver')
            .setDescription("Recipient's keypair ID or your keymapping name")
            .setRequired(false),
        ),
    /* Stryker restore all */

    /**
     * Creates a channel mapping that stores default sender and optional receiver
     * keypairs for a channel, enabling /message encrypt with content only.
     *
     * @param {import('discord.js').ChatInputCommandInteraction} interaction
     */
    async execute(interaction) {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });

        const userId        = interaction.user.id;
        const name          = interaction.options.getString('name', true).trim();
        const channelId     = interaction.options.getString('channel_id')?.trim() ?? interaction.channelId;
        const senderInput   = interaction.options.getString('sender', true).trim();
        const receiverInput = interaction.options.getString('receiver')?.trim() ?? null;

        const senderKp   = await resolveSenderKeypair(interaction, userId, senderInput);
        if (senderKp === null) return;

        let receiverKpId = null;
        let receiverKmId = null;
        if (receiverInput !== null) {
            const resolved = await resolveReceiverForMapping(interaction, userId, receiverInput);
            if (!resolved) return;
            ({ keypairId: receiverKpId, keymappingId: receiverKmId } = resolved);
        }

        const result = await channelmappingService.createChannelMapping(userId, name, channelId, senderKp.id, receiverKpId, receiverKmId);
        if (!result.success) {
            return interaction.editReply({ embeds: [embedBuilderFactory.create().setDescription(result.reason)] });
        }

        return interaction.editReply({
            embeds: [embedBuilderFactory.create()
                .setTitle('Channel Mapping Created')
                .addFields(
                    { name: 'Name', value: name, inline: true },
                    { name: 'Channel', value: `<#${channelId}>`, inline: true },
                    { name: 'Sender keypair', value: senderKp.name, inline: true },
                    ...(receiverKpId ? [{ name: 'Receiver keypair', value: receiverKpId, inline: true }] : []),
                    { name: 'Default', value: result.isDefault ? 'Yes' : 'No', inline: true },
                )],
        });
    },
};

/**
 * Resolve a sender keypair by name or UUID, verifying ownership.
 * Returns the full keypair row, or null after sending an error reply.
 *
 * @param {import('discord.js').ChatInputCommandInteraction} interaction
 * @param {string} userId
 * @param {string} input
 * @returns {Promise<object|null>}
 */
async function resolveSenderKeypair(interaction, userId, input) {
    if (constantProvisioning.UUID_RE.test(input)) {
        const kp = await keypairService.getKeypairById(input);
        if (!kp || kp.user_id !== userId) {
            await interaction.editReply({ embeds: [embedBuilderFactory.create().setDescription(`No keypair found with ID \`${input}\`.`)] });
            return null;
        }
        return kp;
    }
    const kp = await keypairService.getKeypairByName(userId, input);
    if (!kp) {
        await interaction.editReply({ embeds: [embedBuilderFactory.create().setDescription(`You don't have a keypair named \`${input}\`.`)] });
        return null;
    }
    return kp;
}

/**
 * Resolve a receiver keypair by UUID or keymapping name.
 * Returns { keypairId, keymappingId } or null after sending an error reply.
 *
 * @param {import('discord.js').ChatInputCommandInteraction} interaction
 * @param {string} userId
 * @param {string} input
 * @returns {Promise<{ keypairId: string, keymappingId: string|null }|null>}
 */
async function resolveReceiverForMapping(interaction, userId, input) {
    if (constantProvisioning.UUID_RE.test(input)) {
        const kp = await keypairService.getKeypairById(input);
        if (!kp) {
            await interaction.editReply({ embeds: [embedBuilderFactory.create().setDescription(`No keypair found with ID \`${input}\`.`)] });
            return null;
        }
        if (kp.user_id === userId) {
            await interaction.editReply({ embeds: [embedBuilderFactory.create().setDescription('You cannot set your own keypair as the receiver.')] });
            return null;
        }
        return { keypairId: kp.id, keymappingId: null };
    }
    const mapping = await keymappingService.getKeymappingByName(userId, input);
    if (!mapping) {
        await interaction.editReply({ embeds: [embedBuilderFactory.create().setDescription(`No keymapping named \`${input}\` found.`)] });
        return null;
    }
    return { keypairId: mapping.keypair_id, keymappingId: mapping.id };
}
