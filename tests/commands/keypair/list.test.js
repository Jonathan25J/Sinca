jest.mock('discord.js', () => require('../../helpers/discordMock'));

jest.mock('../../../database/management/services/keypairService');
jest.mock('../../../utils/factory/EmbedBuilderFactory');

const keypairService      = require('../../../database/management/services/keypairService');
const embedBuilderFactory = require('../../../utils/factory/EmbedBuilderFactory');
const { makeInteraction, makeEmbed } = require('../../helpers/commandHelpers');
const command = require('../../../commands/keypair/list');

let mockEmbed;

beforeEach(() => {
    jest.clearAllMocks();
    mockEmbed = makeEmbed();
    embedBuilderFactory.create = jest.fn().mockReturnValue(mockEmbed);
});

describe('keypair list', () => {
    it('exports data and execute', () => {
        expect(command.data).toBeDefined();
        expect(typeof command.execute).toBe('function');
    });

    it('shows empty state when no keypairs', async () => {
        const interaction = makeInteraction();
        keypairService.listKeypairs = jest.fn().mockResolvedValue([]);

        await command.execute(interaction);

        expect(interaction.deferReply).toHaveBeenCalledWith({ flags: 64 });
        expect(mockEmbed.setDescription).toHaveBeenCalledWith('You have no keypairs yet.');
    });

    it('lists keypairs without tags', async () => {
        const interaction = makeInteraction();
        keypairService.listKeypairs = jest.fn().mockResolvedValue([
            { id: 'uuid-1', name: 'mykey', is_default: false, is_daily: false, is_shared: false },
        ]);

        await command.execute(interaction);

        expect(mockEmbed.setTitle).toHaveBeenCalledWith('Your Keypairs');
        expect(mockEmbed.addFields).toHaveBeenCalledWith([{ name: 'mykey', value: 'uuid-1' }]);
    });

    it('lists keypair with default tag', async () => {
        const interaction = makeInteraction();
        keypairService.listKeypairs = jest.fn().mockResolvedValue([
            { id: 'uuid-1', name: 'mykey', is_default: true, is_daily: false, is_shared: false },
        ]);

        await command.execute(interaction);

        expect(mockEmbed.addFields).toHaveBeenCalledWith([
            { name: 'mykey  (default)', value: 'uuid-1' },
        ]);
    });

    it('lists keypair with daily tag', async () => {
        const interaction = makeInteraction();
        keypairService.listKeypairs = jest.fn().mockResolvedValue([
            { id: 'uuid-2', name: 'dailykey', is_default: false, is_daily: true, is_shared: false },
        ]);

        await command.execute(interaction);

        expect(mockEmbed.addFields).toHaveBeenCalledWith([
            { name: 'dailykey  (daily)', value: 'uuid-2' },
        ]);
    });

    it('lists keypair with shared tag', async () => {
        const interaction = makeInteraction();
        keypairService.listKeypairs = jest.fn().mockResolvedValue([
            { id: 'uuid-3', name: 'sharedkey', is_default: false, is_daily: false, is_shared: true },
        ]);

        await command.execute(interaction);

        expect(mockEmbed.addFields).toHaveBeenCalledWith([
            { name: 'sharedkey  (shared)', value: 'uuid-3' },
        ]);
    });
});
