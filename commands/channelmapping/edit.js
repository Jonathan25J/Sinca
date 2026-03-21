const { SlashCommandSubcommandBuilder, MessageFlags } = require('discord.js');
const channelmappingService = require('../../database/management/services/channelmappingService');
const embedBuilderFactory = require('../../utils/factory/EmbedBuilderFactory');
const commandValidationHelper = require('../../utils/helpers/CommandValidationHelper');
const i18n = require('../../utils/services/I18nService');

module.exports = {
  /* Stryker disable all */
  data: new SlashCommandSubcommandBuilder()
    .setName('edit')
    .setDescription('Edit the keypairs of an existing channel mapping')
    .addStringOption((opt) =>
      opt
        .setName('name')
        .setDescription('Name of the channel mapping to edit')
        .setRequired(true)
        .setMinLength(1)
        .setMaxLength(100),
    )
    .addStringOption((opt) =>
      opt
        .setName('new_name')
        .setDescription('New name for this channel mapping')
        .setRequired(false)
        .setMinLength(1)
        .setMaxLength(100),
    )
    .addStringOption((opt) => opt.setName('sender').setDescription('New sender keypair name or ID').setRequired(false))
    .addStringOption((opt) =>
      opt
        .setName('receiver')
        .setDescription('New receiver keypair ID or keymapping name (ignored when clear_receiver is true)')
        .setRequired(false),
    )
    .addBooleanOption((opt) =>
      opt
        .setName('clear_receiver')
        .setDescription('Remove the receiver keypair from this channel mapping')
        .setRequired(false),
    )
    .addBooleanOption((opt) =>
      opt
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

    const userId = interaction.user.id;
    const name = interaction.options.getString('name', true).trim();
    const newName = interaction.options.getString('new_name')?.trim() ?? null;
    const senderInput = interaction.options.getString('sender')?.trim() ?? null;
    const receiverInput = interaction.options.getString('receiver')?.trim() ?? null;
    const clearReceiver = interaction.options.getBoolean('clear_receiver') ?? false;
    const isDefault = interaction.options.getBoolean('is_default') ?? undefined;

    if (isDefault === false) {
      return interaction.editReply({
        embeds: [embedBuilderFactory.create().setDescription(i18n.t('channelmapping.edit.cannotUnsetDefault'))],
      });
    }

    if (
      newName === null &&
      senderInput === null &&
      receiverInput === null &&
      !clearReceiver &&
      isDefault === undefined
    ) {
      return interaction.editReply({
        embeds: [embedBuilderFactory.create().setDescription(i18n.t('channelmapping.edit.noFieldsProvided'))],
      });
    }

    let newSenderKpId = undefined;
    if (senderInput !== null) {
      const senderKp = await commandValidationHelper.resolveSenderKeypair(interaction, userId, senderInput);
      if (senderKp === null) return;
      newSenderKpId = senderKp.id;
    }

    let receiverData = undefined;
    if (clearReceiver) {
      receiverData = null;
    } else if (receiverInput !== null) {
      receiverData = await commandValidationHelper.resolveReceiverForMapping(interaction, userId, receiverInput);
      if (!receiverData) return;
    }

    const result = await channelmappingService.editChannelMapping(
      userId,
      name,
      newName,
      newSenderKpId,
      receiverData,
      isDefault,
    );
    return interaction.editReply({
      embeds: [
        embedBuilderFactory
          .create()
          .setDescription(result.success ? i18n.t('channelmapping.edit.success') : result.reason),
      ],
    });
  },
};
