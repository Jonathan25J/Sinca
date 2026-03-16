const { SlashCommandSubcommandBuilder, MessageFlags } = require('discord.js');
const keypairService          = require('../../database/management/services/keypairService');
const keymappingService       = require('../../database/management/services/keymappingService');
const channelmappingService   = require('../../database/management/services/channelmappingService');
const embedBuilderFactory     = require('../../utils/factory/EmbedBuilderFactory');
const constantProvisioning    = require('../../utils/provisioning/ConstantProvisioning');

module.exports = {
    data: new SlashCommandSubcommandBuilder()
        .setName('edit')
        .setDescription('Edit the keypairs of an existing channel mapping')
        .addStringOption(opt => opt
            .setName('channel_id')
            .setDescription('Channel ID (defaults to the current channel)')
            .setRequired(false),
        )
        .addStringOption(opt => opt
            .setName('sender')
            .setDescription('New sender keypair name or ID')
            .setRequired(false),
        )
        .addStringOption(opt => opt
            .setName('receiver')
            .setDescription("New receiver keypair ID or keymapping name (ignored when clear_receiver is true)")
            .setRequired(false),
        )
        .addBooleanOption(opt => opt
            .setName('clear_receiver')
            .setDescription('Remove the receiver keypair from this channel mapping')
            .setRequired(false),
        ),

    /**
     * Edits an existing channel mapping. At least one of sender, receiver, or
     * clear_receiver must be provided.
     *
     * @param {import('discord.js').ChatInputCommandInteraction} interaction
     */
    async execute(interaction) {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });

        const userId        = interaction.user.id;
        const channelId     = interaction.options.getString('channel_id')?.trim() ?? interaction.channelId;
        const senderInput   = interaction.options.getString('sender')?.trim()  ?? null;
        const receiverInput = interaction.options.getString('receiver')?.trim() ?? null;
        const clearReceiver = interaction.options.getBoolean('clear_receiver') ?? false;

        if (senderInput === null && receiverInput === null && !clearReceiver) {
            return interaction.editReply({
                embeds: [embedBuilderFactory.create().setDescription('Provide at least one field to update: `sender`, `receiver`, or `clear_receiver`.')],
            });
        }

        let newSenderKpId = undefined;
        if (senderInput !== null) {
            newSenderKpId = await resolveSenderKeypairId(interaction, userId, senderInput);
            if (newSenderKpId === null) return;
        }

        let receiverData = undefined;
        if (clearReceiver) {
            receiverData = null;
        } else if (receiverInput !== null) {
            receiverData = await resolveReceiverForMapping(interaction, userId, receiverInput);
            if (!receiverData) return;
        }

        const result = await channelmappingService.editChannelMapping(userId, channelId, newSenderKpId, receiverData);
        return interaction.editReply({
            embeds: [embedBuilderFactory.create().setDescription(result.success ? 'Channel mapping updated.' : result.reason)],
        });
    },
};

/**
 * Resolve a sender keypair by name or UUID, verifying ownership.
 * Returns the keypair UUID, or null after sending an error reply.
 *
 * @param {import('discord.js').ChatInputCommandInteraction} interaction
 * @param {string} userId
 * @param {string} input
 * @returns {Promise<string|null>}
 */
async function resolveSenderKeypairId(interaction, userId, input) {
    if (constantProvisioning.UUID_RE.test(input)) {
        const kp = await keypairService.getKeypairById(input);
        if (!kp || kp.user_id !== userId) {
            await interaction.editReply({ embeds: [embedBuilderFactory.create().setDescription(`No keypair found with ID \`${input}\`.`)] });
            return null;
        }
        return kp.id;
    }
    const kp = await keypairService.getKeypairByName(userId, input);
    if (!kp) {
        await interaction.editReply({ embeds: [embedBuilderFactory.create().setDescription(`You don't have a keypair named \`${input}\`.`)] });
        return null;
    }
    return kp.id;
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
