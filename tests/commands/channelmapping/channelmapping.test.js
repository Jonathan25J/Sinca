jest.mock('discord.js', () => require('../../helpers/discordMock'));

jest.mock('../../../commands/channelmapping/create', () => ({ data: {}, execute: jest.fn().mockResolvedValue(undefined) }));
jest.mock('../../../commands/channelmapping/remove', () => ({ data: {}, execute: jest.fn().mockResolvedValue(undefined) }));
jest.mock('../../../commands/channelmapping/list',   () => ({ data: {}, execute: jest.fn().mockResolvedValue(undefined) }));
jest.mock('../../../commands/channelmapping/edit',   () => ({ data: {}, execute: jest.fn().mockResolvedValue(undefined) }));

const createCommand = require('../../../commands/channelmapping/create');
const removeCommand = require('../../../commands/channelmapping/remove');
const listCommand   = require('../../../commands/channelmapping/list');
const editCommand   = require('../../../commands/channelmapping/edit');
const { makeInteraction } = require('../../helpers/commandHelpers');
const command = require('../../../commands/channelmapping/channelmapping');

beforeEach(() => jest.clearAllMocks());

describe('channelmapping dispatcher', () => {
    it('exports data and execute', () => {
        expect(command.data).toBeDefined();
        expect(typeof command.execute).toBe('function');
    });

    const cases = [
        ['create', () => createCommand.execute],
        ['remove', () => removeCommand.execute],
        ['list',   () => listCommand.execute],
        ['edit',   () => editCommand.execute],
    ];

    test.each(cases)('dispatches %s subcommand', async (sub, getCmd) => {
        const interaction = makeInteraction();
        interaction.options.getSubcommand = jest.fn().mockReturnValue(sub);

        await command.execute(interaction);

        expect(getCmd()).toHaveBeenCalledWith(interaction);
    });

    it('replies with unknown subcommand for unknown sub', async () => {
        const interaction = makeInteraction();
        interaction.options.getSubcommand = jest.fn().mockReturnValue('unknown');

        await command.execute(interaction);

        expect(interaction.reply).toHaveBeenCalledWith(expect.objectContaining({ content: 'Unknown subcommand.' }));
    });
});
