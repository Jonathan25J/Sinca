jest.mock('discord.js', () => require('../../helpers/discordMock'));

jest.mock('../../../database/management/services/keypairService');
jest.mock('../../../database/management/services/keymappingService');
jest.mock('../../../database/management/services/channelmappingService');
jest.mock('../../../utils/factory/EmbedBuilderFactory');
jest.mock('../../../utils/provisioning/ConstantProvisioning', () => ({
    UUID_RE: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
}));

const keypairService        = require('../../../database/management/services/keypairService');
const keymappingService     = require('../../../database/management/services/keymappingService');
const channelmappingService = require('../../../database/management/services/channelmappingService');
const embedBuilderFactory   = require('../../../utils/factory/EmbedBuilderFactory');
const { makeInteraction, makeEmbed } = require('../../helpers/commandHelpers');
const i18n    = require('../../../utils/services/I18nService');
const command = require('../../../commands/channelmapping/create');

const SENDER_UUID    = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const RECEIVER_UUID  = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
const senderKp    = { id: SENDER_UUID,   user_id: 'user-123',   name: 'mykey' };
const receiverKp  = { id: RECEIVER_UUID, user_id: 'other-user', name: 'theirkey' };

let mockEmbed;

beforeEach(() => {
    jest.clearAllMocks();
    mockEmbed = makeEmbed();
    embedBuilderFactory.create = jest.fn().mockReturnValue(mockEmbed);
});

describe('channelmapping create', () => {
    it('creates mapping with sender by name (no receiver)', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockImplementation((key) => {
            if (key === 'name')   return 'mychan';
            if (key === 'sender') return 'mykey';
            return null;
        });
        keypairService.getKeypairByName     = jest.fn().mockResolvedValue(senderKp);
        channelmappingService.createChannelMapping = jest.fn().mockResolvedValue({ success: true, isDefault: true });

        await command.execute(interaction);

        expect(mockEmbed.setTitle).toHaveBeenCalledWith(i18n.t('channelmapping.create.title'));
    });

    it('creates mapping with sender by UUID', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockImplementation((key) => {
            if (key === 'name')   return 'mychan';
            if (key === 'sender') return SENDER_UUID;
            return null;
        });
        keypairService.getKeypairById = jest.fn().mockResolvedValue(senderKp);
        channelmappingService.createChannelMapping = jest.fn().mockResolvedValue({ success: true, isDefault: false });

        await command.execute(interaction);

        expect(mockEmbed.setTitle).toHaveBeenCalledWith(i18n.t('channelmapping.create.title'));
    });

    it('shows error when sender by UUID not found', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockImplementation((key) => {
            if (key === 'name')   return 'mychan';
            if (key === 'sender') return SENDER_UUID;
            return null;
        });
        keypairService.getKeypairById = jest.fn().mockResolvedValue(null);

        await command.execute(interaction);

        expect(mockEmbed.setDescription).toHaveBeenCalledWith(i18n.t('common.errors.keypairNotFoundById', { id: SENDER_UUID }));
    });

    it('shows error when sender by UUID belongs to another user', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockImplementation((key) => {
            if (key === 'name')   return 'mychan';
            if (key === 'sender') return SENDER_UUID;
            return null;
        });
        keypairService.getKeypairById = jest.fn().mockResolvedValue({ id: SENDER_UUID, user_id: 'other-user' });

        await command.execute(interaction);

        expect(mockEmbed.setDescription).toHaveBeenCalledWith(i18n.t('common.errors.keypairNotFoundById', { id: SENDER_UUID }));
    });

    it('shows error when sender by name not found', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockImplementation((key) => {
            if (key === 'name')   return 'mychan';
            if (key === 'sender') return 'badkey';
            return null;
        });
        keypairService.getKeypairByName = jest.fn().mockResolvedValue(null);

        await command.execute(interaction);

        expect(mockEmbed.setDescription).toHaveBeenCalledWith(i18n.t('common.errors.keypairNotFoundByName', { name: 'badkey' }));
    });

    it('creates mapping with receiver by UUID', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockImplementation((key) => {
            if (key === 'name')     return 'mychan';
            if (key === 'sender')   return 'mykey';
            if (key === 'receiver') return RECEIVER_UUID;
            return null;
        });
        keypairService.getKeypairByName = jest.fn().mockResolvedValue(senderKp);
        keypairService.getKeypairById   = jest.fn().mockResolvedValue(receiverKp);
        channelmappingService.createChannelMapping = jest.fn().mockResolvedValue({ success: true, isDefault: true });

        await command.execute(interaction);

        expect(mockEmbed.setTitle).toHaveBeenCalledWith(i18n.t('channelmapping.create.title'));
    });

    it('shows error when receiver UUID not found', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockImplementation((key) => {
            if (key === 'name')     return 'mychan';
            if (key === 'sender')   return 'mykey';
            if (key === 'receiver') return RECEIVER_UUID;
            return null;
        });
        keypairService.getKeypairByName = jest.fn().mockResolvedValue(senderKp);
        keypairService.getKeypairById   = jest.fn().mockResolvedValue(null);

        await command.execute(interaction);

        expect(mockEmbed.setDescription).toHaveBeenCalledWith(i18n.t('common.errors.keypairNotFoundById', { id: RECEIVER_UUID }));
    });

    it('shows error when receiver is own keypair', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockImplementation((key) => {
            if (key === 'name')     return 'mychan';
            if (key === 'sender')   return 'mykey';
            if (key === 'receiver') return RECEIVER_UUID;
            return null;
        });
        keypairService.getKeypairByName = jest.fn().mockResolvedValue(senderKp);
        keypairService.getKeypairById   = jest.fn().mockResolvedValue({ id: RECEIVER_UUID, user_id: 'user-123' });

        await command.execute(interaction);

        expect(mockEmbed.setDescription).toHaveBeenCalledWith(i18n.t('common.errors.cannotSetOwnReceiver'));
    });

    it('creates mapping with receiver by keymapping name', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockImplementation((key) => {
            if (key === 'name')     return 'mychan';
            if (key === 'sender')   return 'mykey';
            if (key === 'receiver') return 'alice';
            return null;
        });
        keypairService.getKeypairByName       = jest.fn().mockResolvedValue(senderKp);
        keymappingService.getKeymappingByName  = jest.fn().mockResolvedValue({ id: 'km-1', keypair_id: RECEIVER_UUID });
        channelmappingService.createChannelMapping = jest.fn().mockResolvedValue({ success: true, isDefault: true });

        await command.execute(interaction);

        expect(mockEmbed.setTitle).toHaveBeenCalledWith(i18n.t('channelmapping.create.title'));
    });

    it('shows error when receiver keymapping not found', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockImplementation((key) => {
            if (key === 'name')     return 'mychan';
            if (key === 'sender')   return 'mykey';
            if (key === 'receiver') return 'unknownmap';
            return null;
        });
        keypairService.getKeypairByName       = jest.fn().mockResolvedValue(senderKp);
        keymappingService.getKeymappingByName  = jest.fn().mockResolvedValue(null);

        await command.execute(interaction);

        expect(mockEmbed.setDescription).toHaveBeenCalledWith(i18n.t('common.errors.keymappingNotFoundByName', { name: 'unknownmap' }));
    });

    it('shows failure reason from service', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockImplementation((key) => {
            if (key === 'name')   return 'mychan';
            if (key === 'sender') return 'mykey';
            return null;
        });
        keypairService.getKeypairByName = jest.fn().mockResolvedValue(senderKp);
        channelmappingService.createChannelMapping = jest.fn().mockResolvedValue({ success: false, reason: i18n.t('channelmapping.service.duplicateName', { name: 'mychan' }) });

        await command.execute(interaction);

        expect(mockEmbed.setDescription).toHaveBeenCalledWith(i18n.t('channelmapping.service.duplicateName', { name: 'mychan' }));
    });

    it('uses custom channel_id when provided', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockImplementation((key) => {
            if (key === 'name')       return 'mychan';
            if (key === 'sender')     return 'mykey';
            if (key === 'channel_id') return 'custom-channel';
            return null;
        });
        keypairService.getKeypairByName = jest.fn().mockResolvedValue(senderKp);
        channelmappingService.createChannelMapping = jest.fn().mockResolvedValue({ success: true, isDefault: false });

        await command.execute(interaction);

        expect(channelmappingService.createChannelMapping).toHaveBeenCalledWith(
            'user-123', 'mychan', 'custom-channel', SENDER_UUID, null, null,
        );
    });
});
