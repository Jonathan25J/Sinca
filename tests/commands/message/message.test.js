jest.mock('discord.js', () => require('../../helpers/discordMock'));

jest.mock('../../../commands/message/encrypt', () => ({ data: {}, execute: jest.fn().mockResolvedValue(undefined) }));
jest.mock('../../../commands/message/decrypt', () => ({ data: {}, execute: jest.fn().mockResolvedValue(undefined) }));

const encryptCommand = require('../../../commands/message/encrypt');
const decryptCommand = require('../../../commands/message/decrypt');
const { makeInteraction } = require('../../helpers/commandHelpers');
const command = require('../../../commands/message/message');

beforeEach(() => jest.clearAllMocks());

describe('message dispatcher', () => {
    it('exports data and execute', () => {
        expect(command.data).toBeDefined();
        expect(typeof command.execute).toBe('function');
    });

    it('dispatches encrypt subcommand', async () => {
        const interaction = makeInteraction();
        interaction.options.getSubcommand = jest.fn().mockReturnValue('encrypt');

        await command.execute(interaction);

        expect(encryptCommand.execute).toHaveBeenCalledWith(interaction);
    });

    it('dispatches decrypt subcommand', async () => {
        const interaction = makeInteraction();
        interaction.options.getSubcommand = jest.fn().mockReturnValue('decrypt');

        await command.execute(interaction);

        expect(decryptCommand.execute).toHaveBeenCalledWith(interaction);
    });

    it('replies unknown for unknown subcommand', async () => {
        const interaction = makeInteraction();
        interaction.options.getSubcommand = jest.fn().mockReturnValue('unknown');

        await command.execute(interaction);

        expect(interaction.reply).toHaveBeenCalledWith(expect.objectContaining({ content: 'Unknown subcommand.' }));
    });
});
