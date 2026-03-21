const { SlashCommandSubcommandBuilder, MessageFlags } = require('discord.js');
const keypairService = require('../../database/management/services/keypairService');
const keymappingService = require('../../database/management/services/keymappingService');
const channelmappingService = require('../../database/management/services/channelmappingService');
const cryptoService = require('../../utils/services/CryptoService');
const embedBuilderFactory = require('../../utils/factory/EmbedBuilderFactory');
const logger = require('../../logger');
const constantProvisioning = require('../../utils/provisioning/ConstantProvisioning');
const i18n = require('../../utils/services/I18nService');

module.exports = {
  /* Stryker disable all */
  data: new SlashCommandSubcommandBuilder()
    .setName('encrypt')
    .setDescription('Encrypt a message with your keypair so another user can decrypt it')
    .addStringOption((opt) =>
      opt
        .setName('content')
        .setDescription('The plaintext message to encrypt')
        .setRequired(true)
        .setMaxLength(constantProvisioning.MAX_PLAINTEXT_LEN),
    )
    .addStringOption((opt) =>
      opt
        .setName('keypair')
        .setDescription('Name of your keypair to encrypt with (uses channel mapping default if omitted)')
        .setRequired(false),
    )
    .addStringOption((opt) =>
      opt
        .setName('receiver_keypair')
        .setDescription('Keypair ID or keymapping name of the recipient (leave empty to encrypt only for yourself)')
        .setRequired(false),
    )
    .addStringOption((opt) =>
      opt
        .setName('channelmapping')
        .setDescription('Channel mapping name to use instead of the default')
        .setRequired(false),
    )
    .addUserOption((opt) =>
      opt.setName('user').setDescription('User to mention in the encrypted message').setRequired(false),
    ),
  /* Stryker restore all */

  async execute(interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const user = interaction.user;
    const userId = user.id;
    const content = interaction.options.getString('content', true);
    const keypairInput = interaction.options.getString('keypair')?.trim() ?? null;
    const receiverInput = interaction.options.getString('receiver_keypair')?.trim() ?? null;
    const channelmappingInput = interaction.options.getString('channelmapping')?.trim() ?? null;
    const mentionUser = interaction.options.getUser('user') ?? null;

    const channelMapping = await resolveChannelMapping(
      interaction,
      userId,
      channelmappingInput,
      keypairInput,
      receiverInput,
    );
    if (channelMapping === false) return; // No mapping found for given name

    const senderKp = await resolveSenderKp(interaction, userId, keypairInput, channelMapping);
    if (!senderKp) return;

    const recipientResult = await resolveRecipientKp(interaction, userId, senderKp, receiverInput, channelMapping);
    if (!recipientResult) return;

    const { kp: recipientKp, isSelfEncrypt } = recipientResult;

    let payload;
    try {
      payload = buildEncryptedPayload(senderKp, recipientKp, content);
    } catch (err) {
      logger.error('encryptMessage failed:', err);
      return interaction.editReply({
        embeds: [embedBuilderFactory.create().setDescription(i18n.t('message.encrypt.failed'))],
      });
    }

    await interaction.deleteReply();
    return interaction.followUp({ embeds: [buildReplyEmbed(user, mentionUser, payload, isSelfEncrypt)] });
  },
};

/**
 * Resolve the channel mapping to use. If a channelmapping name is given, fetch
 * it by name. Otherwise fall back to the default mapping for the current channel
 * only when neither keypair option is provided (message-only invocation). Returns
 * null when no mapping is needed, or false after sending an error reply.
 */
async function resolveChannelMapping(interaction, userId, channelmappingInput, keypairInput, receiverInput) {
  if (channelmappingInput !== null) {
    const mapping = await channelmappingService.getChannelMappingByName(userId, channelmappingInput);
    if (!mapping) {
      await interaction.editReply({
        embeds: [
          embedBuilderFactory
            .create()
            .setDescription(i18n.t('common.errors.channelmappingNotFoundByName', { name: channelmappingInput })),
        ],
      });
      return false;
    }
    if (mapping.channel_id !== interaction.channelId) {
      await interaction.editReply({
        embeds: [embedBuilderFactory.create().setDescription(i18n.t('message.encrypt.channelmappingWrongChannel'))],
      });
      return false;
    }
    return mapping;
  }
  if (keypairInput === null && receiverInput === null) {
    return channelmappingService.getChannelMapping(userId, interaction.channelId);
  }
  return null;
}

/**
 * Resolve the sender's keypair: use the provided name, fall back to the channel
 * mapping's sender keypair, or error if neither is available.
 */
async function resolveSenderKp(interaction, userId, keypairInput, channelMapping) {
  if (keypairInput !== null) {
    return resolveSenderKeypair(interaction, userId, keypairInput);
  }
  if (!channelMapping) {
    await interaction.editReply({
      embeds: [embedBuilderFactory.create().setDescription(i18n.t('message.encrypt.noKeypairOrMapping'))],
    });
    return null;
  }
  const kp = await keypairService.getKeypairById(channelMapping.sender_keypair_id);
  if (!kp || kp.user_id !== userId) {
    await interaction.editReply({
      embeds: [embedBuilderFactory.create().setDescription(i18n.t('message.encrypt.senderKeypairMissing'))],
    });
    return null;
  }
  return kp;
}

/**
 * Resolve the recipient's keypair: use the provided value, fall back to the
 * channel mapping's receiver keypair, or default to self-encrypt.
 */
async function resolveRecipientKp(interaction, userId, senderKp, receiverInput, channelMapping) {
  if (receiverInput !== null) {
    return resolveRecipientKeypair(interaction, userId, senderKp, receiverInput);
  }
  if (channelMapping?.receiver_keypair_id) {
    const recipientKp = await keypairService.getKeypairById(channelMapping.receiver_keypair_id);
    if (!recipientKp) {
      await interaction.editReply({
        embeds: [embedBuilderFactory.create().setDescription(i18n.t('message.encrypt.receiverKeypairMissing'))],
      });
      return null;
    }
    return { kp: recipientKp, isSelfEncrypt: false };
  }
  return { kp: senderKp, isSelfEncrypt: true };
}

/**
 * Resolve the sender's keypair by name. Returns null (after replying with
 * an error) if the keypair does not exist.
 */
async function resolveSenderKeypair(interaction, userId, keypairName) {
  const senderKp = await keypairService.getKeypairByName(userId, keypairName);
  if (!senderKp) {
    await interaction.editReply({
      embeds: [
        embedBuilderFactory
          .create()
          .setDescription(i18n.t('common.errors.keypairNotFoundByName', { name: keypairName })),
      ],
    });
    return null;
  }
  return senderKp;
}

/**
 * Resolve a keypair ID from a UUID or keymapping name. Returns the UUID
 * directly if the input matches, otherwise looks up the keymapping.
 * Returns null after sending an error reply if the keymapping is not found.
 *
 * @param {import('discord.js').ChatInputCommandInteraction} interaction
 * @param {string} userId
 * @param {string} targetValue - A UUID or keymapping name.
 * @returns {Promise<string|null>}
 */
async function resolveTargetKeypairId(interaction, userId, targetValue) {
  if (constantProvisioning.UUID_RE.test(targetValue)) return targetValue;

  const mapping = await keymappingService.getKeymappingByName(userId, targetValue);
  if (!mapping) {
    await interaction.editReply({
      embeds: [
        embedBuilderFactory
          .create()
          .setDescription(i18n.t('message.encrypt.noKeypairOrKeymapping', { name: targetValue })),
      ],
    });
    return null;
  }
  return mapping.keypair_id;
}

async function resolveRecipientKeypair(interaction, userId, senderKp, targetValue) {
  if (targetValue === null) {
    return { kp: senderKp, isSelfEncrypt: true };
  }

  const keypairId = await resolveTargetKeypairId(interaction, userId, targetValue);
  if (!keypairId) return null;

  const recipientKp = await keypairService.getKeypairById(keypairId);
  if (!recipientKp) {
    await interaction.editReply({
      embeds: [
        embedBuilderFactory.create().setDescription(i18n.t('common.errors.keypairNotFoundById', { id: keypairId })),
      ],
    });
    return null;
  }
  if (recipientKp.user_id === userId) {
    await interaction.editReply({
      embeds: [embedBuilderFactory.create().setDescription(i18n.t('message.encrypt.cannotEncryptToSelf'))],
    });
    return null;
  }
  return { kp: recipientKp, isSelfEncrypt: false };
}

/**
 * Build the serialized encrypted payload from sender and recipient keypairs.
 *
 * @param {object} senderKp - The sender's keypair row.
 * @param {object} recipientKp - The recipient's keypair row.
 * @param {string} content - The plaintext message to encrypt.
 * @returns {string} The base64-serialized encrypted payload.
 */
function buildEncryptedPayload(senderKp, recipientKp, content) {
  const enc = cryptoService.encryptMessage({
    message: content,
    senderKpId: senderKp.id,
    recipientKpId: recipientKp.id,
    senderPubKeyB64: senderKp.public_key,
    recipientPubKeyB64: recipientKp.public_key,
    senderSigningPrivKeyEnc: senderKp.signing_private_key_enc,
  });
  return cryptoService.serializePayload(senderKp.id, recipientKp.id, enc);
}

/**
 * Build the reply embed containing the encrypted payload and optional mention.
 *
 * @param {import('discord.js').User} user - The sending user.
 * @param {import('discord.js').User|null} mentionUser - Optional user to mention.
 * @param {string} payload - The serialized encrypted payload.
 * @param {boolean} isSelfEncrypt - Whether the sender encrypted for themselves.
 * @returns {import('discord.js').EmbedBuilder}
 */
function buildReplyEmbed(user, mentionUser, payload, isSelfEncrypt) {
  const avatarURL = user.displayAvatarURL({ dynamic: true, size: 4096 });
  const description = mentionUser ? `${mentionUser}\n\n${payload}` : payload;

  const embed = embedBuilderFactory
    .create()
    .setAuthor({ name: user.displayName ?? user.username, iconURL: avatarURL })
    .setDescription(description);

  if (isSelfEncrypt) embed.setFooter({ text: i18n.t('message.encrypt.selfEncryptFooter') });
  return embed;
}
