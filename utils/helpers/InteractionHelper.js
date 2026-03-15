const { MessageFlags } = require('discord.js');

/**
 * InteractionHelper provides utilities for consistent interaction replies.
 * Primarily used for switching a non-ephemeral deferred reply into an
 * ephemeral follow-up (e.g. when an error occurs during /message encrypt).
 */
class InteractionHelper {

    /**
     * Replace the current deferred reply with a short marker, delete it, then
     * send an ephemeral follow-up. This is useful when a command initially
     * deferred non-ephemerally but needs to respond with an ephemeral error.
     *
     * @param {import('discord.js').ChatInputCommandInteraction} interaction
     * @param {object} followUpOptions - Options forwarded to `interaction.followUp`.
     * @returns {Promise<import('discord.js').Message>}
     */
    async ephemeralWithProcessing(interaction, followUpOptions) {
        try {
            await interaction.editReply({ content: 'Processing...' });
        } catch {
            // ignore if editing fails (no deferred reply, etc.)
        }

        try {
            await interaction.deleteReply();
        } catch {
            // ignore deletion errors
        }

        return interaction.followUp({ ...followUpOptions, flags: MessageFlags.Ephemeral });
    }
}

const interactionHelper = new InteractionHelper();
module.exports = interactionHelper;
