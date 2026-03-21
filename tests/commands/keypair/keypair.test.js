jest.mock('discord.js', () => require('../../helpers/discordMock'));

jest.mock('../../../commands/keypair/create',    () => ({ data: {}, execute: jest.fn().mockResolvedValue(undefined) }));
jest.mock('../../../commands/keypair/list',      () => ({ data: {}, execute: jest.fn().mockResolvedValue(undefined) }));
jest.mock('../../../commands/keypair/remove',    () => ({ data: {}, execute: jest.fn().mockResolvedValue(undefined) }));
jest.mock('../../../commands/keypair/edit',      () => ({ data: {}, execute: jest.fn().mockResolvedValue(undefined) }));
jest.mock('../../../commands/keypair/share',     () => ({ data: {}, execute: jest.fn().mockResolvedValue(undefined) }));
jest.mock('../../../commands/keypair/import',    () => ({ data: {}, execute: jest.fn().mockResolvedValue(undefined) }));
jest.mock('../../../commands/keypair/stopShare', () => ({ data: {}, execute: jest.fn().mockResolvedValue(undefined) }));
jest.mock('../../../commands/keypair/export',    () => ({ data: {}, execute: jest.fn().mockResolvedValue(undefined) }));

const createCommand    = require('../../../commands/keypair/create');
const listCommand      = require('../../../commands/keypair/list');
const removeCommand    = require('../../../commands/keypair/remove');
const editCommand      = require('../../../commands/keypair/edit');
const shareCommand     = require('../../../commands/keypair/share');
const importCommand    = require('../../../commands/keypair/import');
const stopShareCommand = require('../../../commands/keypair/stopShare');
const exportCommand    = require('../../../commands/keypair/export');
const { makeInteraction } = require('../../helpers/commandHelpers');
const command = require('../../../commands/keypair/keypair');

beforeEach(() => jest.clearAllMocks());

describe('keypair dispatcher', () => {
    it('exports data and execute', () => {
        expect(command.data).toBeDefined();
        expect(typeof command.execute).toBe('function');
    });

    const cases = [
        ['create',     () => createCommand.execute],
        ['list',       () => listCommand.execute],
        ['remove',     () => removeCommand.execute],
        ['edit',       () => editCommand.execute],
        ['share',      () => shareCommand.execute],
        ['import',     () => importCommand.execute],
        ['stop-share', () => stopShareCommand.execute],
        ['export',     () => exportCommand.execute],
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
