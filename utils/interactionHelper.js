/**
 * Helpers for consistent interaction replies: show a short "Processing..."
 * edit, delete it, then send an ephemeral followUp. Useful for errors.
 */
const { MessageFlags } = require('discord.js');

async function ephemeralWithProcessing(interaction, followUpOptions) {
    try {
        // Replace the deferred reply content with a short processing marker.
        await interaction.editReply({ content: 'Processing...' });
    } catch (err) {
        // ignore if editing fails (no deferred reply, etc.)
    }

    try {
        // Remove the temporary reply so the followUp looks clean.
        await interaction.deleteReply();
    } catch (err) {
        // ignore deletion errors
    }

    // Send the final message using ephemeral followUp.
    return interaction.followUp({ ...followUpOptions, flags: MessageFlags.Ephemeral });
}

module.exports = { ephemeralWithProcessing };
