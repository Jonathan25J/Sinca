jest.mock('discord.js', () => require('../../helpers/discordMock'));

jest.mock('../../../commands/keymapping/create', () => ({ data: {}, execute: jest.fn().mockResolvedValue(undefined) }));
jest.mock('../../../commands/keymapping/list',   () => ({ data: {}, execute: jest.fn().mockResolvedValue(undefined) }));
jest.mock('../../../commands/keymapping/remove', () => ({ data: {}, execute: jest.fn().mockResolvedValue(undefined) }));
jest.mock('../../../commands/keymapping/edit',   () => ({ data: {}, execute: jest.fn().mockResolvedValue(undefined) }));

const createCommand = require('../../../commands/keymapping/create');
const listCommand   = require('../../../commands/keymapping/list');
const removeCommand = require('../../../commands/keymapping/remove');
const editCommand   = require('../../../commands/keymapping/edit');
const { makeInteraction } = require('../../helpers/commandHelpers');
const command = require('../../../commands/keymapping/keymapping');

beforeEach(() => jest.clearAllMocks());

describe('keymapping dispatcher', () => {
    it('exports data and execute', () => {
        expect(command.data).toBeDefined();
        expect(typeof command.execute).toBe('function');
    });

    const cases = [
        ['create', () => createCommand.execute],
        ['list',   () => listCommand.execute],
        ['remove', () => removeCommand.execute],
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
