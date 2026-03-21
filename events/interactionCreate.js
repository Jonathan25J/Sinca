const { Events, MessageFlags } = require('discord.js');
const logger            = require('../logger');
const userProvisioning  = require('../utils/provisioning/UserProvisioning');
const i18n              = require('../utils/services/I18nService');

const decryptContext = require('../commands/message/decryptContext');

/** Custom ID prefix used by the context menu decrypt modal. */
const DECRYPT_MODAL_PREFIX = 'sinca-decrypt';

module.exports = {
	name: Events.InteractionCreate,
	async execute(interaction) {
        // Provision the user's default & daily keypairs once per calendar day.
        // Runs for every interaction type (commands, modals, etc.) so commands
        // never need to call provisionUserKeypairs themselves.
        await provisionUser(interaction.user.id);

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
 * Silently provisions the user's keypairs. Errors are logged but never
 * propagated — a provisioning failure must not prevent the command from
 * running (the command itself will surface a relevant error if needed).
 *
 * @param {string} userId - The Discord user snowflake ID.
 */
async function provisionUser(userId) {
    try {
        await userProvisioning.ensureProvisioned(userId);
    } catch (err) {
        logger.error('User provisioning failed:', err);
    }
}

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
            await interaction.followUp({ content: i18n.t('common.commandError'), flags: MessageFlags.Ephemeral });
        } else if (interaction.deferred) {
            await interaction.editReply({ content: i18n.t('common.commandError') });
        } else {
            await interaction.reply({ content: i18n.t('common.commandError'), flags: MessageFlags.Ephemeral });
        }
    } catch (replyErr) {
        logger.error('Failed to notify user about command error:', replyErr);
    }
}
