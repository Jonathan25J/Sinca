jest.mock('discord.js', () => require('../../helpers/discordMock'));

jest.mock('../../../database/management/services/keypairService');
jest.mock('../../../utils/factory/EmbedBuilderFactory');
jest.mock('../../../utils/provisioning/ConstantProvisioning', () => ({
    UUID_RE: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
}));

const keypairService      = require('../../../database/management/services/keypairService');
const embedBuilderFactory = require('../../../utils/factory/EmbedBuilderFactory');
const { makeInteraction, makeEmbed } = require('../../helpers/commandHelpers');
const command = require('../../../commands/keypair/import');

let mockEmbed;

beforeEach(() => {
    jest.clearAllMocks();
    mockEmbed = makeEmbed();
    embedBuilderFactory.create = jest.fn().mockReturnValue(mockEmbed);
});

describe('keypair import', () => {
    it('exports data and execute', () => {
        expect(command.data).toBeDefined();
        expect(typeof command.execute).toBe('function');
    });

    it('rejects invalid UUID format', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockImplementation((key) => {
            if (key === 'id')       return 'not-a-uuid';
            if (key === 'password') return 'pass123';
            return null;
        });

        await command.execute(interaction);

        expect(mockEmbed.setDescription).toHaveBeenCalledWith('Invalid keypair ID format.');
        expect(keypairService.importKeypair).not.toHaveBeenCalled();
    });

    it('imports successfully', async () => {
        const interaction = makeInteraction();
        const validId = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890';
        interaction.options.getString.mockImplementation((key) => {
            if (key === 'id')       return validId;
            if (key === 'password') return 'pass123';
            return null;
        });
        keypairService.importKeypair = jest.fn().mockResolvedValue({ success: true, name: 'imported', id: validId });

        await command.execute(interaction);

        expect(mockEmbed.setTitle).toHaveBeenCalledWith('Keypair Imported');
    });

    it('shows failure reason', async () => {
        const interaction = makeInteraction();
        const validId = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890';
        interaction.options.getString.mockImplementation((key) => {
            if (key === 'id')       return validId;
            if (key === 'password') return 'wrongpass';
            return null;
        });
        keypairService.importKeypair = jest.fn().mockResolvedValue({ success: false, reason: 'Invalid password.' });

        await command.execute(interaction);

        expect(mockEmbed.setDescription).toHaveBeenCalledWith('Invalid password.');
    });

    it('imports with a custom name', async () => {
        const interaction = makeInteraction();
        const validId = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890';
        interaction.options.getString.mockImplementation((key) => {
            if (key === 'id')       return validId;
            if (key === 'password') return 'pass123';
            if (key === 'name')     return 'colleague-key';
            return null;
        });
        keypairService.importKeypair = jest.fn().mockResolvedValue({ success: true, name: 'colleague-key', id: validId });

        await command.execute(interaction);

        expect(keypairService.importKeypair).toHaveBeenCalledWith('user-123', validId, 'pass123', 'colleague-key');
        expect(mockEmbed.setTitle).toHaveBeenCalledWith('Keypair Imported');
    });
});
