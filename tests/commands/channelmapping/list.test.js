jest.mock('discord.js', () => require('../../helpers/discordMock'));

jest.mock('../../../database/management/services/channelmappingService');
jest.mock('../../../utils/factory/EmbedBuilderFactory');

const channelmappingService = require('../../../database/management/services/channelmappingService');
const embedBuilderFactory   = require('../../../utils/factory/EmbedBuilderFactory');
const { makeInteraction, makeEmbed } = require('../../helpers/commandHelpers');
const command = require('../../../commands/channelmapping/list');

let mockEmbed;

beforeEach(() => {
    jest.clearAllMocks();
    mockEmbed = makeEmbed();
    embedBuilderFactory.create = jest.fn().mockReturnValue(mockEmbed);
});

describe('channelmapping list', () => {
    it('exports data and execute', () => {
        expect(command.data).toBeDefined();
        expect(typeof command.execute).toBe('function');
    });

    it('shows empty state', async () => {
        const interaction = makeInteraction();
        channelmappingService.listChannelMappings = jest.fn().mockResolvedValue([]);

        await command.execute(interaction);

        expect(mockEmbed.setDescription).toHaveBeenCalledWith(expect.stringContaining('no channel mappings'));
    });

    it('lists mappings without receiver', async () => {
        const interaction = makeInteraction();
        channelmappingService.listChannelMappings = jest.fn().mockResolvedValue([
            {
                name: 'mychan',
                channel_id: 'ch-1',
                is_default: true,
                sender_keypair_name: 'mykey',
                receiver_keypair_id: null,
                receiver_keymapping_id: null,
            },
        ]);

        await command.execute(interaction);

        expect(mockEmbed.setTitle).toHaveBeenCalledWith('Your Channel Mappings');
        expect(mockEmbed.addFields).toHaveBeenCalled();
    });

    it('lists mappings with receiver via keymapping', async () => {
        const interaction = makeInteraction();
        channelmappingService.listChannelMappings = jest.fn().mockResolvedValue([
            {
                name: 'mychan',
                channel_id: 'ch-1',
                is_default: false,
                sender_keypair_name: 'mykey',
                receiver_keypair_id: 'uuid-r',
                receiver_keymapping_id: 'km-1',
                receiver_keymapping_name: 'alice',
            },
        ]);

        await command.execute(interaction);

        expect(mockEmbed.addFields).toHaveBeenCalled();
    });

    it('lists mapping with direct receiver keypair (no keymapping)', async () => {
        const interaction = makeInteraction();
        channelmappingService.listChannelMappings = jest.fn().mockResolvedValue([
            {
                name: 'mychan',
                channel_id: 'ch-1',
                is_default: false,
                sender_keypair_name: 'mykey',
                receiver_keypair_id: 'uuid-r',
                receiver_keymapping_id: null,
                receiver_keymapping_name: null,
            },
        ]);

        await command.execute(interaction);

        const [[fields]] = mockEmbed.addFields.mock.calls;
        expect(fields[0].value).toContain('Receiver: uuid-r');
        expect(fields[0].value).not.toContain('via keymapping');
    });
});
