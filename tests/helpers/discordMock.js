/**
 * Shared factory for the discord.js mock used across all command tests.
 *
 * Setter methods return `this` for chaining. Builder methods that accept a
 * callback (addStringOption, addSubcommand, etc.) call the callback with a
 * fresh chain object so that option-setup arrow functions inside command
 * `data` definitions are exercised and counted by Jest's coverage.
 *
 * Usage in test files:
 *   jest.mock('discord.js', () => require('../../helpers/discordMock'));
 */
const chain = () => {
    const o = {};

    [
        'setName', 'setDescription', 'setRequired', 'setMinLength', 'setMaxLength',
        'setMinValue', 'setMaxValue', 'setAutocomplete', 'setContexts', 'setType',
        'setCustomId', 'setTitle', 'setLabel', 'setStyle', 'setPlaceholder',
        'setValue', 'setFooter', 'setAuthor', 'addChoices',
    ].forEach(m => { o[m] = jest.fn().mockReturnValue(o); });

    [
        'addStringOption', 'addIntegerOption', 'addNumberOption',
        'addBooleanOption', 'addUserOption', 'addChannelOption',
        'addRoleOption', 'addMentionableOption', 'addAttachmentOption',
        'addSubcommand', 'addSubcommandGroup',
    ].forEach(m => {
        o[m] = jest.fn().mockImplementation((cb) => {
            if (typeof cb === 'function') cb(chain());
            return o;
        });
    });

    o.addComponents = jest.fn().mockReturnValue(o);

    return o;
};

module.exports = {
    SlashCommandBuilder:           jest.fn().mockImplementation(chain),
    SlashCommandSubcommandBuilder: jest.fn().mockImplementation(chain),
    ContextMenuCommandBuilder:     jest.fn().mockImplementation(chain),
    ModalBuilder:                  jest.fn().mockImplementation(chain),
    ActionRowBuilder:              jest.fn().mockImplementation(chain),
    TextInputBuilder:              jest.fn().mockImplementation(chain),
    TextInputStyle:                { Short: 1, Paragraph: 2 },
    ApplicationCommandType:        { ChatInput: 1, User: 2, Message: 3 },
    InteractionContextType:        { Guild: 0, BotDM: 1, PrivateChannel: 2 },
    MessageFlags:                  { Ephemeral: 64 },
};
