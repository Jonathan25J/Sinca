const { SlashCommandSubcommandBuilder, MessageFlags } = require('discord.js');
const channelmappingService = require('../../database/management/services/channelmappingService');
const embedBuilderFactory = require('../../utils/factory/EmbedBuilderFactory');
const i18n = require('../../utils/services/I18nService');

module.exports = {
  /* Stryker disable all */
  data: new SlashCommandSubcommandBuilder().setName('list').setDescription('List your channel mappings'),
  /* Stryker restore all */

  /**
   * Lists all channel mappings belonging to the invoking user, grouped by channel.
   *
   * @param {import('discord.js').ChatInputCommandInteraction} interaction
   */
  async execute(interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const mappings = await channelmappingService.listChannelMappings(interaction.user.id);

    if (!mappings.length) {
      return interaction.editReply({
        embeds: [embedBuilderFactory.create().setDescription(i18n.t('channelmapping.list.empty'))],
      });
    }

    const channels = new Map();
    for (const m of mappings) {
      if (!channels.has(m.channel_id)) channels.set(m.channel_id, []);
      channels.get(m.channel_id).push(m);
    }

    const fields = [...channels.entries()].map(([channelId, channelMappings]) => ({
      name: `<#${channelId}>`,
      value:
        channelMappings
          .map((m) =>
            [
              `▫️ **${m.name}**${m.is_default ? i18n.t('channelmapping.list.defaultTag') : ''}`,
              i18n.t('channelmapping.list.sender', { name: m.sender_keypair_name }),
              this.getReceiverDescription(m),
            ].join('\n'),
          )
          .join('\n\n') + '\n\u200b',
    }));

    return interaction.editReply({
      embeds: [embedBuilderFactory.create().setTitle(i18n.t('channelmapping.list.title')).addFields(fields)],
    });
  },

  /**
   * Gets the receiver description for a channel mapping.
   *
   * @param {Object} mapping - The channel mapping object
   * @returns {string} The receiver description
   */
  getReceiverDescription(mapping) {
    if (!mapping.receiver_keypair_id) {
      return i18n.t('channelmapping.list.receiverNone');
    }

    if (mapping.receiver_keymapping_id) {
      return i18n.t('channelmapping.list.receiverViaKeymapping', {
        id: mapping.receiver_keypair_id,
        name: mapping.receiver_keymapping_name,
      });
    }

    return i18n.t('channelmapping.list.receiver', { id: mapping.receiver_keypair_id });
  },
};
