jest.mock('discord.js', () => require('../../helpers/discordMock'));

jest.mock('../../../database/management/services/channelmappingService');
jest.mock('../../../utils/factory/EmbedBuilderFactory');

const channelmappingService = require('../../../database/management/services/channelmappingService');
const embedBuilderFactory   = require('../../../utils/factory/EmbedBuilderFactory');
const { makeInteraction, makeEmbed } = require('../../helpers/commandHelpers');
const i18n    = require('../../../utils/services/I18nService');
const command = require('../../../commands/channelmapping/list');

let mockEmbed;

beforeEach(() => {
    jest.clearAllMocks();
    mockEmbed = makeEmbed();
    embedBuilderFactory.create = jest.fn().mockReturnValue(mockEmbed);
});

describe('channelmapping list', () => {
    it('shows empty state', async () => {
        const interaction = makeInteraction();
        channelmappingService.listChannelMappings = jest.fn().mockResolvedValue([]);

        await command.execute(interaction);

        expect(mockEmbed.setDescription).toHaveBeenCalledWith(i18n.t('channelmapping.list.empty'));
    });

    it('groups mappings by channel, showing channel as field name', async () => {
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

        expect(mockEmbed.setTitle).toHaveBeenCalledWith(i18n.t('channelmapping.list.title'));
        const [[fields]] = mockEmbed.addFields.mock.calls;
        expect(fields[0].name).toBe('<#ch-1>');
        expect(fields[0].value).toContain('mychan');
        expect(fields[0].value).toContain(i18n.t('channelmapping.list.defaultTag'));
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

        const [[fields]] = mockEmbed.addFields.mock.calls;
        expect(fields[0].value).toContain(i18n.t('channelmapping.list.receiverViaKeymapping', { id: 'uuid-r', name: 'alice' }));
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
        expect(fields[0].value).toContain(i18n.t('channelmapping.list.receiver', { id: 'uuid-r' }));
        expect(fields[0].value).not.toContain('via keymapping');
    });

    it('places multiple mappings for the same channel in one field', async () => {
        const interaction = makeInteraction();
        channelmappingService.listChannelMappings = jest.fn().mockResolvedValue([
            {
                name: 'mapping-a',
                channel_id: 'ch-1',
                is_default: true,
                sender_keypair_name: 'keyA',
                receiver_keypair_id: null,
                receiver_keymapping_id: null,
            },
            {
                name: 'mapping-b',
                channel_id: 'ch-1',
                is_default: false,
                sender_keypair_name: 'keyB',
                receiver_keypair_id: null,
                receiver_keymapping_id: null,
            },
        ]);

        await command.execute(interaction);

        const [[fields]] = mockEmbed.addFields.mock.calls;
        expect(fields).toHaveLength(1);
        expect(fields[0].name).toBe('<#ch-1>');
        expect(fields[0].value).toContain('mapping-a');
        expect(fields[0].value).toContain('mapping-b');
    });

    it('creates one field per channel when mappings span multiple channels', async () => {
        const interaction = makeInteraction();
        channelmappingService.listChannelMappings = jest.fn().mockResolvedValue([
            {
                name: 'map-1',
                channel_id: 'ch-1',
                is_default: true,
                sender_keypair_name: 'key1',
                receiver_keypair_id: null,
                receiver_keymapping_id: null,
            },
            {
                name: 'map-2',
                channel_id: 'ch-2',
                is_default: true,
                sender_keypair_name: 'key2',
                receiver_keypair_id: null,
                receiver_keymapping_id: null,
            },
        ]);

        await command.execute(interaction);

        const [[fields]] = mockEmbed.addFields.mock.calls;
        expect(fields).toHaveLength(2);
        expect(fields[0].name).toBe('<#ch-1>');
        expect(fields[1].name).toBe('<#ch-2>');
    });
});
