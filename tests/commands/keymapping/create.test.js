jest.mock('discord.js', () => require('../../helpers/discordMock'));

jest.mock('../../../database/management/services/keypairService');
jest.mock('../../../database/management/services/keymappingService');
jest.mock('../../../utils/factory/EmbedBuilderFactory');
jest.mock('../../../utils/provisioning/ConstantProvisioning', () => ({
    UUID_RE: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
}));
jest.mock('../../../logger', () => ({ error: jest.fn(), info: jest.fn() }));

const keypairService      = require('../../../database/management/services/keypairService');
const keymappingService   = require('../../../database/management/services/keymappingService');
const embedBuilderFactory = require('../../../utils/factory/EmbedBuilderFactory');
const { makeInteraction, makeEmbed } = require('../../helpers/commandHelpers');
const command = require('../../../commands/keymapping/create');

const VALID_UUID = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890';

let mockEmbed;

beforeEach(() => {
    jest.clearAllMocks();
    mockEmbed = makeEmbed();
    embedBuilderFactory.create = jest.fn().mockReturnValue(mockEmbed);
});

describe('keymapping create', () => {
    it('exports data and execute', () => {
        expect(command.data).toBeDefined();
        expect(typeof command.execute).toBe('function');
    });

    it('rejects invalid UUID format', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockImplementation((key) => {
            if (key === 'name')       return 'alice';
            if (key === 'keypair_id') return 'not-a-uuid';
            return null;
        });

        await command.execute(interaction);

        expect(mockEmbed.setDescription).toHaveBeenCalledWith('Invalid keypair ID format.');
        expect(keypairService.getKeypairById).not.toHaveBeenCalled();
    });

    it('shows error when keypair not found', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockImplementation((key) => {
            if (key === 'name')       return 'alice';
            if (key === 'keypair_id') return VALID_UUID;
            return null;
        });
        keypairService.getKeypairById = jest.fn().mockResolvedValue(null);

        await command.execute(interaction);

        expect(mockEmbed.setDescription).toHaveBeenCalledWith(expect.stringContaining('No keypair found'));
    });

    it('shows error when targeting own keypair', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockImplementation((key) => {
            if (key === 'name')       return 'alice';
            if (key === 'keypair_id') return VALID_UUID;
            return null;
        });
        keypairService.getKeypairById = jest.fn().mockResolvedValue({ id: VALID_UUID, user_id: 'user-123' });

        await command.execute(interaction);

        expect(mockEmbed.setDescription).toHaveBeenCalledWith('You cannot create a keymapping to your own keypair.');
    });

    it('creates keymapping successfully', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockImplementation((key) => {
            if (key === 'name')       return 'alice';
            if (key === 'keypair_id') return VALID_UUID;
            return null;
        });
        keypairService.getKeypairById      = jest.fn().mockResolvedValue({ id: VALID_UUID, user_id: 'other-user' });
        keymappingService.createKeymapping = jest.fn().mockResolvedValue(undefined);

        await command.execute(interaction);

        expect(mockEmbed.setTitle).toHaveBeenCalledWith('Keymapping Created');
    });

    it('handles duplicate name error (23505)', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockImplementation((key) => {
            if (key === 'name')       return 'alice';
            if (key === 'keypair_id') return VALID_UUID;
            return null;
        });
        keypairService.getKeypairById = jest.fn().mockResolvedValue({ id: VALID_UUID, user_id: 'other-user' });
        const err = Object.assign(new Error('duplicate'), { code: '23505' });
        keymappingService.createKeymapping = jest.fn().mockRejectedValue(err);

        await command.execute(interaction);

        expect(mockEmbed.setDescription).toHaveBeenCalledWith(expect.stringContaining('already have a keymapping named'));
    });

    it('handles generic error', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockImplementation((key) => {
            if (key === 'name')       return 'alice';
            if (key === 'keypair_id') return VALID_UUID;
            return null;
        });
        keypairService.getKeypairById = jest.fn().mockResolvedValue({ id: VALID_UUID, user_id: 'other-user' });
        keymappingService.createKeymapping = jest.fn().mockRejectedValue(new Error('db error'));

        await command.execute(interaction);

        expect(mockEmbed.setDescription).toHaveBeenCalledWith('Failed to create keymapping.');
    });
});
