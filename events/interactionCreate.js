const { Events, MessageFlags } = require('discord.js');
const logger = require('../logger');

const decryptContext = require('../commands/message/decryptContext');

/** Custom ID prefix used by the context menu decrypt modal. */
const DECRYPT_MODAL_PREFIX = 'sinca-decrypt';

module.exports = {
	name: Events.InteractionCreate,
	async execute(interaction) {

        // ── Modal submits ────────────────────────────────────────────────────
        if (interaction.isModalSubmit()) {
            if (interaction.customId.startsWith(DECRYPT_MODAL_PREFIX + ':')) {
                const [, channelId, messageId] = interaction.customId.split(':');
                try {
                    await decryptContext.handleModal(interaction, [channelId, messageId]);
                } catch (err) {
                    logger.error('Error in decrypt modal handler:', err);
                }
            }
            return;
        }

        // ── Slash commands & message context menu commands ───────────────────
		if (!interaction.isChatInputCommand() && !interaction.isMessageContextMenuCommand()) return;

		const command = interaction.client.commands.get(interaction.commandName);

		if (!command) {
			logger.error(`No command matching ${interaction.commandName} was found.`);
			return;
		}

		// auto-defer if command takes longer than ~2.5s
		let deferTimer = setTimeout(async () => {
			if (!interaction.isRepliable()) return;
			if (!interaction.deferred && !interaction.replied) {
				try {
					await interaction.deferReply({ flags: MessageFlags.Ephemeral });
				} catch (err) {
					logger.error('Failed to auto-defer interaction:', err);
				}
			}
		}, 2500);

		try {
			await command.execute(interaction);
			clearTimeout(deferTimer);
		} catch (error) {
			clearTimeout(deferTimer);
			logger.error(error);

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
	},
};