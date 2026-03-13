const { EmbedBuilder } = require('discord.js');

/** Default colour applied to every embed the bot sends. */
const DEFAULT_COLOR = 0x5865F2;

class EmbedBuilderFactory {
    /**
     * Creates a new EmbedBuilder pre-configured with the default bot colour.
     * Chain additional methods (setTitle, setDescription, addFields, …) on the
     * returned builder before passing it to an interaction reply.
     *
     * @returns {EmbedBuilder}
     */
    create() {
        return new EmbedBuilder().setColor(DEFAULT_COLOR);
    }
}

module.exports = new EmbedBuilderFactory();
