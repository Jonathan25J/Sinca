const { Events, MessageFlags } = require('discord.js');
const logger = require('../logger');

const decryptContext = require('../commands/message/decryptContext');
const encryptContext = require('../commands/message/encryptContext');

/** Custom ID prefix used by the context menu decrypt modal. */
const DECRYPT_MODAL_PREFIX = 'sinca-decrypt';
/** Custom ID prefix used by the context menu encrypt modal. */
const ENCRYPT_MODAL_PREFIX = 'sinca-encrypt';

module.exports = {
	name: Events.InteractionCreate,
	async execute(interaction) {
        if (interaction.isModalSubmit()) {
            await handleModalSubmit(interaction);
            return;
        }

        // ── Slash commands & message context menu commands ───────────────────
		if (!interaction.isChatInputCommand() && !interaction.isMessageContextMenuCommand()) return;

		const command = interaction.client.commands.get(interaction.commandName);

		if (!command) {
			logger.error(`No command matching ${interaction.commandName} was found.`);
			return;
		}

		const deferTimer = scheduleAutodefer(interaction);

		try {
			await command.execute(interaction);
			clearTimeout(deferTimer);
		} catch (error) {
			clearTimeout(deferTimer);
			logger.error(error);
			await notifyCommandError(interaction);
		}
	},
};

/**
 * Routes a modal submit interaction to the correct command handler based on
 * the modal's custom ID prefix.
 *
 * @param {import('discord.js').ModalSubmitInteraction} interaction
 */
async function handleModalSubmit(interaction) {
    if (interaction.customId.startsWith(DECRYPT_MODAL_PREFIX + ':')) {
        const [, channelId, messageId] = interaction.customId.split(':');
        try {
            await decryptContext.handleModal(interaction, [channelId, messageId]);
        } catch (err) {
            logger.error('Error in decrypt modal handler:', err);
        }
    } else if (interaction.customId.startsWith(ENCRYPT_MODAL_PREFIX + ':')) {
        const [, channelId, messageId] = interaction.customId.split(':');
        try {
            await encryptContext.handleModal(interaction, [channelId, messageId]);
        } catch (err) {
            logger.error('Error in encrypt modal handler:', err);
        }
    }
}

/**
 * Schedules an auto-defer after 2.5 s so interactions that take a while don't
 * time out before the command has a chance to reply.
 *
 * @param {import('discord.js').Interaction} interaction
 * @returns {ReturnType<typeof setTimeout>}
 */
function scheduleAutodefer(interaction) {
    return setTimeout(async () => {
        if (!interaction.isRepliable()) return;
        if (!interaction.deferred && !interaction.replied) {
            try {
                await interaction.deferReply({ flags: MessageFlags.Ephemeral });
            } catch (err) {
                logger.error('Failed to auto-defer interaction:', err);
            }
        }
    }, 2500);
}

/**
 * Attempts to send an error message to the user after a command throws.
 * Silently ignores reply failures so a secondary error never masks the first.
 *
 * @param {import('discord.js').Interaction} interaction
 */
async function notifyCommandError(interaction) {
    if (!interaction.isRepliable()) return;
    try {
        if (interaction.replied) {
            await interaction.followUp({ content: 'There was an error while executing this command!', flags: MessageFlags.Ephemeral });
        } else if (interaction.deferred) {
            await interaction.editReply({ content: 'There was an error while executing this command!' });
        } else {
            await interaction.reply({ content: 'There was an error while executing this command!', flags: MessageFlags.Ephemeral });
        }
    } catch (replyErr) {
        logger.error('Failed to notify user about command error:', replyErr);
    }
}
