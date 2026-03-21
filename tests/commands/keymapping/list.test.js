jest.mock('discord.js', () => require('../../helpers/discordMock'));

jest.mock('../../../database/management/services/keymappingService');
jest.mock('../../../utils/factory/EmbedBuilderFactory');

const keymappingService   = require('../../../database/management/services/keymappingService');
const embedBuilderFactory = require('../../../utils/factory/EmbedBuilderFactory');
const { makeInteraction, makeEmbed } = require('../../helpers/commandHelpers');
const command = require('../../../commands/keymapping/list');

let mockEmbed;

beforeEach(() => {
    jest.clearAllMocks();
    mockEmbed = makeEmbed();
    embedBuilderFactory.create = jest.fn().mockReturnValue(mockEmbed);
});

describe('keymapping list', () => {
    it('exports data and execute', () => {
        expect(command.data).toBeDefined();
        expect(typeof command.execute).toBe('function');
    });

    it('shows empty state', async () => {
        const interaction = makeInteraction();
        keymappingService.listKeymappings = jest.fn().mockResolvedValue([]);

        await command.execute(interaction);

        expect(mockEmbed.setDescription).toHaveBeenCalledWith(expect.stringContaining('no keymappings'));
    });

    it('lists keymappings', async () => {
        const interaction = makeInteraction();
        keymappingService.listKeymappings = jest.fn().mockResolvedValue([
            { name: 'alice', keypair_id: 'uuid-1' },
            { name: 'bob',   keypair_id: 'uuid-2' },
        ]);

        await command.execute(interaction);

        expect(mockEmbed.setTitle).toHaveBeenCalledWith('Your Keymappings');
        expect(mockEmbed.addFields).toHaveBeenCalledWith([
            { name: 'alice', value: 'uuid-1' },
            { name: 'bob',   value: 'uuid-2' },
        ]);
    });
});
