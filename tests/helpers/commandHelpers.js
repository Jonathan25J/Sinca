/**
 * Shared helpers for testing Discord commands.
 *
 * Provides:
 *  - makeInteraction(overrides) — builds a minimal mock Discord interaction
 *  - makeEmbed()                — returns a chainable EmbedBuilder stub
 */

/**
 * Creates a mock Discord interaction object suitable for unit-testing command
 * `execute()` methods.  All methods are Jest mock functions and all option
 * getters return `null` by default.
 *
 * @param {object} [overrides] - Properties to merge into the base interaction.
 * @returns {object} Mock interaction.
 */
function makeInteraction(overrides = {}) {
    return {
        user: {
            id:             'user-123',
            displayName:    'TestUser',
            username:       'testuser',
            displayAvatarURL: jest.fn().mockReturnValue('https://cdn.example.com/avatar.png'),
        },
        channelId: 'channel-123',
        options: {
            getString:     jest.fn().mockReturnValue(null),
            getUser:       jest.fn().mockReturnValue(null),
            getBoolean:    jest.fn().mockReturnValue(null),
            getSubcommand: jest.fn().mockReturnValue(null),
        },
        fields: {
            getTextInputValue: jest.fn().mockReturnValue(''),
        },
        targetMessage: { embeds: [] },
        deferReply:    jest.fn().mockResolvedValue(undefined),
        editReply:     jest.fn().mockResolvedValue(undefined),
        reply:         jest.fn().mockResolvedValue(undefined),
        deleteReply:   jest.fn().mockResolvedValue(undefined),
        followUp:      jest.fn().mockResolvedValue(undefined),
        showModal:     jest.fn().mockResolvedValue(undefined),
        ...overrides,
    };
}

/**
 * Creates a chainable mock EmbedBuilder stub.  Every method returns `this` so
 * chains like `.setTitle('x').addFields([])` work without throwing.
 *
 * @returns {object} Chainable EmbedBuilder-like mock.
 */
function makeEmbed() {
    const embed = {};
    const methods = [
        'setTitle', 'setDescription', 'addFields',
        'setAuthor', 'setFooter', 'setColor', 'setURL',
    ];
    for (const m of methods) {
        embed[m] = jest.fn().mockReturnThis();
    }
    return embed;
}

module.exports = { makeInteraction, makeEmbed };
