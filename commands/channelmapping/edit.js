const { SlashCommandSubcommandBuilder, MessageFlags } = require('discord.js');
const keypairService          = require('../../database/management/services/keypairService');
const keymappingService       = require('../../database/management/services/keymappingService');
const channelmappingService   = require('../../database/management/services/channelmappingService');
const embedBuilderFactory     = require('../../utils/factory/EmbedBuilderFactory');
const constantProvisioning    = require('../../utils/provisioning/ConstantProvisioning');
const i18n                    = require('../../utils/services/I18nService');

module.exports = {
    /* Stryker disable all */
    data: new SlashCommandSubcommandBuilder()
        .setName('edit')
        .setDescription('Edit the keypairs of an existing channel mapping')
        .addStringOption(opt => opt
            .setName('name')
            .setDescription('Name of the channel mapping to edit')
            .setRequired(true)
            .setMinLength(1)
            .setMaxLength(100),
        )
        .addStringOption(opt => opt
            .setName('new_name')
            .setDescription('New name for this channel mapping')
            .setRequired(false)
            .setMinLength(1)
            .setMaxLength(100),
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
        )
        .addBooleanOption(opt => opt
            .setName('is_default')
            .setDescription('Set this channel mapping as the default for its channel')
            .setRequired(false),
        ),
    /* Stryker restore all */

    /**
     * Edits an existing channel mapping. At least one of new_name, sender,
     * receiver, clear_receiver, or is_default must be provided.
     *
     * @param {import('discord.js').ChatInputCommandInteraction} interaction
     */
    async execute(interaction) {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });

        const userId        = interaction.user.id;
        const name          = interaction.options.getString('name', true).trim();
        const newName       = interaction.options.getString('new_name')?.trim() ?? null;
        const senderInput   = interaction.options.getString('sender')?.trim()  ?? null;
        const receiverInput = interaction.options.getString('receiver')?.trim() ?? null;
        const clearReceiver = interaction.options.getBoolean('clear_receiver') ?? false;
        const isDefault     = interaction.options.getBoolean('is_default') ?? undefined;

        if (isDefault === false) {
            return interaction.editReply({
                embeds: [embedBuilderFactory.create().setDescription(i18n.t('channelmapping.edit.cannotUnsetDefault'))],
            });
        }

        if (newName === null && senderInput === null && receiverInput === null && !clearReceiver && isDefault === undefined) {
            return interaction.editReply({
                embeds: [embedBuilderFactory.create().setDescription(i18n.t('channelmapping.edit.noFieldsProvided'))],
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

        const result = await channelmappingService.editChannelMapping(userId, name, newName, newSenderKpId, receiverData, isDefault);
        return interaction.editReply({
            embeds: [embedBuilderFactory.create().setDescription(result.success ? i18n.t('channelmapping.edit.success') : result.reason)],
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
            await interaction.editReply({ embeds: [embedBuilderFactory.create().setDescription(i18n.t('common.errors.keypairNotFoundById', { id: input }))] });
            return null;
        }
        return kp.id;
    }
    const kp = await keypairService.getKeypairByName(userId, input);
    if (!kp) {
        await interaction.editReply({ embeds: [embedBuilderFactory.create().setDescription(i18n.t('common.errors.keypairNotFoundByName', { name: input }))] });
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
            await interaction.editReply({ embeds: [embedBuilderFactory.create().setDescription(i18n.t('common.errors.keypairNotFoundById', { id: input }))] });
            return null;
        }
        if (kp.user_id === userId) {
            await interaction.editReply({ embeds: [embedBuilderFactory.create().setDescription(i18n.t('common.errors.cannotSetOwnReceiver'))] });
            return null;
        }
        return { keypairId: kp.id, keymappingId: null };
    }
    const mapping = await keymappingService.getKeymappingByName(userId, input);
    if (!mapping) {
        await interaction.editReply({ embeds: [embedBuilderFactory.create().setDescription(i18n.t('common.errors.keymappingNotFoundByName', { name: input }))] });
        return null;
    }
    return { keypairId: mapping.keypair_id, keymappingId: mapping.id };
}
