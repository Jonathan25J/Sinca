jest.mock('discord.js', () => require('../../helpers/discordMock'));

jest.mock('../../../database/management/services/keypairService');
jest.mock('../../../utils/factory/EmbedBuilderFactory');
jest.mock('../../../utils/helpers/CommandValidationHelper');

const keypairService           = require('../../../database/management/services/keypairService');
const embedBuilderFactory      = require('../../../utils/factory/EmbedBuilderFactory');
const commandValidationHelper  = require('../../../utils/helpers/CommandValidationHelper');
const { makeInteraction, makeEmbed } = require('../../helpers/commandHelpers');
const command = require('../../../commands/keypair/remove');

let mockEmbed;

beforeEach(() => {
    jest.clearAllMocks();
    mockEmbed = makeEmbed();
    embedBuilderFactory.create = jest.fn().mockReturnValue(mockEmbed);
    commandValidationHelper.validateNameOrId = jest.fn().mockResolvedValue(true);
});

describe('keypair remove', () => {
    it('exports data and execute', () => {
        expect(command.data).toBeDefined();
        expect(typeof command.execute).toBe('function');
    });

    it('removes keypair successfully', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockImplementation((key) => key === 'name' ? 'mykey' : null);
        keypairService.removeKeypair = jest.fn().mockResolvedValue({ success: true });

        await command.execute(interaction);

        expect(interaction.deferReply).toHaveBeenCalledWith({ flags: 64 });
        expect(mockEmbed.setDescription).toHaveBeenCalledWith('Keypair removed.');
    });

    it('shows reason when remove fails', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockImplementation((key) => key === 'name' ? 'mykey' : null);
        keypairService.removeKeypair = jest.fn().mockResolvedValue({ success: false, reason: 'Not found.' });

        await command.execute(interaction);

        expect(mockEmbed.setDescription).toHaveBeenCalledWith('Not found.');
    });

    it('returns early when validateNameOrId fails', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockReturnValue(null);
        commandValidationHelper.validateNameOrId = jest.fn().mockResolvedValue(false);

        await command.execute(interaction);

        expect(keypairService.removeKeypair).not.toHaveBeenCalled();
    });
});
