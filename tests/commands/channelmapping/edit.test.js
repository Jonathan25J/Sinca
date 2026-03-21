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
const command = require('../../../commands/channelmapping/edit');

const SENDER_UUID   = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const RECEIVER_UUID = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
const senderKp      = { id: SENDER_UUID,   user_id: 'user-123', name: 'mykey' };
const receiverKp    = { id: RECEIVER_UUID, user_id: 'other-user', name: 'theirkey' };

let mockEmbed;

beforeEach(() => {
    jest.clearAllMocks();
    mockEmbed = makeEmbed();
    embedBuilderFactory.create = jest.fn().mockReturnValue(mockEmbed);
    channelmappingService.editChannelMapping = jest.fn().mockResolvedValue({ success: true });
});

describe('channelmapping edit', () => {
    it('exports data and execute', () => {
        expect(command.data).toBeDefined();
        expect(typeof command.execute).toBe('function');
    });

    it('shows error when is_default is false', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockReturnValue('mychan');
        interaction.options.getBoolean.mockImplementation((key) => key === 'is_default' ? false : null);

        await command.execute(interaction);

        expect(mockEmbed.setDescription).toHaveBeenCalledWith(expect.stringContaining('cannot unset the default'));
    });

    it('shows error when no fields provided', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockImplementation((key) => key === 'name' ? 'mychan' : null);
        interaction.options.getBoolean.mockReturnValue(null);

        await command.execute(interaction);

        expect(mockEmbed.setDescription).toHaveBeenCalledWith(expect.stringContaining('Provide at least one field'));
    });

    it('renames channel mapping (new_name only)', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockImplementation((key) => {
            if (key === 'name')     return 'mychan';
            if (key === 'new_name') return 'newname';
            return null;
        });
        interaction.options.getBoolean.mockReturnValue(null);

        await command.execute(interaction);

        expect(mockEmbed.setDescription).toHaveBeenCalledWith('Channel mapping updated.');
    });

    it('updates sender by name', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockImplementation((key) => {
            if (key === 'name')   return 'mychan';
            if (key === 'sender') return 'mykey';
            return null;
        });
        interaction.options.getBoolean.mockReturnValue(null);
        keypairService.getKeypairByName = jest.fn().mockResolvedValue(senderKp);

        await command.execute(interaction);

        expect(mockEmbed.setDescription).toHaveBeenCalledWith('Channel mapping updated.');
    });

    it('updates sender by UUID', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockImplementation((key) => {
            if (key === 'name')   return 'mychan';
            if (key === 'sender') return SENDER_UUID;
            return null;
        });
        interaction.options.getBoolean.mockReturnValue(null);
        keypairService.getKeypairById = jest.fn().mockResolvedValue(senderKp);

        await command.execute(interaction);

        expect(mockEmbed.setDescription).toHaveBeenCalledWith('Channel mapping updated.');
    });

    it('shows error when sender UUID not found', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockImplementation((key) => {
            if (key === 'name')   return 'mychan';
            if (key === 'sender') return SENDER_UUID;
            return null;
        });
        interaction.options.getBoolean.mockReturnValue(null);
        keypairService.getKeypairById = jest.fn().mockResolvedValue(null);

        await command.execute(interaction);

        expect(mockEmbed.setDescription).toHaveBeenCalledWith(expect.stringContaining('No keypair found with ID'));
    });

    it('shows error when sender name not found', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockImplementation((key) => {
            if (key === 'name')   return 'mychan';
            if (key === 'sender') return 'badkey';
            return null;
        });
        interaction.options.getBoolean.mockReturnValue(null);
        keypairService.getKeypairByName = jest.fn().mockResolvedValue(null);

        await command.execute(interaction);

        expect(mockEmbed.setDescription).toHaveBeenCalledWith(expect.stringContaining("don't have a keypair named"));
    });

    it('clears receiver when clear_receiver is true', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockImplementation((key) => key === 'name' ? 'mychan' : null);
        interaction.options.getBoolean.mockImplementation((key) => key === 'clear_receiver' ? true : null);

        await command.execute(interaction);

        expect(channelmappingService.editChannelMapping).toHaveBeenCalledWith(
            'user-123', 'mychan', null, undefined, null, undefined,
        );
    });

    it('updates receiver by UUID', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockImplementation((key) => {
            if (key === 'name')     return 'mychan';
            if (key === 'receiver') return RECEIVER_UUID;
            return null;
        });
        interaction.options.getBoolean.mockReturnValue(null);
        keypairService.getKeypairById = jest.fn().mockResolvedValue(receiverKp);

        await command.execute(interaction);

        expect(mockEmbed.setDescription).toHaveBeenCalledWith('Channel mapping updated.');
    });

    it('shows error when receiver UUID is own keypair', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockImplementation((key) => {
            if (key === 'name')     return 'mychan';
            if (key === 'receiver') return RECEIVER_UUID;
            return null;
        });
        interaction.options.getBoolean.mockReturnValue(null);
        keypairService.getKeypairById = jest.fn().mockResolvedValue({ id: RECEIVER_UUID, user_id: 'user-123' });

        await command.execute(interaction);

        expect(mockEmbed.setDescription).toHaveBeenCalledWith(expect.stringContaining('cannot set your own keypair as the receiver'));
    });

    it('updates receiver by keymapping name', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockImplementation((key) => {
            if (key === 'name')     return 'mychan';
            if (key === 'receiver') return 'alice';
            return null;
        });
        interaction.options.getBoolean.mockReturnValue(null);
        keymappingService.getKeymappingByName = jest.fn().mockResolvedValue({ id: 'km-1', keypair_id: RECEIVER_UUID });

        await command.execute(interaction);

        expect(mockEmbed.setDescription).toHaveBeenCalledWith('Channel mapping updated.');
    });

    it('shows error when receiver keymapping not found', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockImplementation((key) => {
            if (key === 'name')     return 'mychan';
            if (key === 'receiver') return 'unknownmap';
            return null;
        });
        interaction.options.getBoolean.mockReturnValue(null);
        keymappingService.getKeymappingByName = jest.fn().mockResolvedValue(null);

        await command.execute(interaction);

        expect(mockEmbed.setDescription).toHaveBeenCalledWith(expect.stringContaining('No keymapping named'));
    });

    it('sets is_default to true', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockImplementation((key) => key === 'name' ? 'mychan' : null);
        interaction.options.getBoolean.mockImplementation((key) => key === 'is_default' ? true : null);

        await command.execute(interaction);

        expect(channelmappingService.editChannelMapping).toHaveBeenCalledWith(
            'user-123', 'mychan', null, undefined, undefined, true,
        );
    });

    it('shows failure reason from service', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockImplementation((key) => {
            if (key === 'name')     return 'mychan';
            if (key === 'new_name') return 'newname';
            return null;
        });
        interaction.options.getBoolean.mockReturnValue(null);
        channelmappingService.editChannelMapping = jest.fn().mockResolvedValue({ success: false, reason: 'Not found.' });

        await command.execute(interaction);

        expect(mockEmbed.setDescription).toHaveBeenCalledWith('Not found.');
    });
});
