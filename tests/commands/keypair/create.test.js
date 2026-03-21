jest.mock('discord.js', () => require('../../helpers/discordMock'));

jest.mock('../../../database/management/services/keypairService');
jest.mock('../../../utils/factory/EmbedBuilderFactory');
jest.mock('../../../logger', () => ({ error: jest.fn(), info: jest.fn() }));

const keypairService      = require('../../../database/management/services/keypairService');
const embedBuilderFactory = require('../../../utils/factory/EmbedBuilderFactory');
const { makeInteraction, makeEmbed } = require('../../helpers/commandHelpers');
const command = require('../../../commands/keypair/create');

let mockEmbed;

beforeEach(() => {
    jest.clearAllMocks();
    mockEmbed = makeEmbed();
    embedBuilderFactory.create = jest.fn().mockReturnValue(mockEmbed);
});

describe('keypair create', () => {
    it('exports data and execute', () => {
        expect(command.data).toBeDefined();
        expect(typeof command.execute).toBe('function');
    });

    it('creates keypair successfully', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockReturnValue('mykey');
        keypairService.createKeypair = jest.fn().mockResolvedValue('uuid-123');

        await command.execute(interaction);

        expect(interaction.deferReply).toHaveBeenCalledWith({ flags: 64 });
        expect(keypairService.createKeypair).toHaveBeenCalledWith('user-123', 'mykey');
        expect(interaction.editReply).toHaveBeenCalled();
        expect(mockEmbed.setTitle).toHaveBeenCalledWith('Keypair Created');
    });

    it('handles duplicate name error (23505)', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockReturnValue('mykey');
        const err = Object.assign(new Error('duplicate'), { code: '23505' });
        keypairService.createKeypair = jest.fn().mockRejectedValue(err);

        await command.execute(interaction);

        expect(mockEmbed.setDescription).toHaveBeenCalledWith(expect.stringContaining('already have a keypair named'));
    });

    it('handles reserved keypair name error', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockReturnValue('default');
        const err = new Error('reserved keypair name: default');
        keypairService.createKeypair = jest.fn().mockRejectedValue(err);

        await command.execute(interaction);

        expect(mockEmbed.setDescription).toHaveBeenCalledWith('reserved keypair name: default');
    });

    it('handles generic error', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockReturnValue('mykey');
        keypairService.createKeypair = jest.fn().mockRejectedValue(new Error('db error'));

        await command.execute(interaction);

        expect(mockEmbed.setDescription).toHaveBeenCalledWith('Failed to create keypair.');
    });

    it('trims whitespace from name before creating', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockReturnValue('  mykey  ');
        keypairService.createKeypair = jest.fn().mockResolvedValue('uuid-123');

        await command.execute(interaction);

        expect(keypairService.createKeypair).toHaveBeenCalledWith('user-123', 'mykey');
    });
});
