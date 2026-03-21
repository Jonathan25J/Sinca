jest.mock('discord.js', () => require('../../helpers/discordMock'));

jest.mock('../../../database/management/services/channelmappingService');
jest.mock('../../../utils/factory/EmbedBuilderFactory');

const channelmappingService = require('../../../database/management/services/channelmappingService');
const embedBuilderFactory   = require('../../../utils/factory/EmbedBuilderFactory');
const { makeInteraction, makeEmbed } = require('../../helpers/commandHelpers');
const command = require('../../../commands/channelmapping/remove');

let mockEmbed;

beforeEach(() => {
    jest.clearAllMocks();
    mockEmbed = makeEmbed();
    embedBuilderFactory.create = jest.fn().mockReturnValue(mockEmbed);
});

describe('channelmapping remove', () => {
    it('exports data and execute', () => {
        expect(command.data).toBeDefined();
        expect(typeof command.execute).toBe('function');
    });

    it('removes channel mapping successfully', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockReturnValue('mychan');
        channelmappingService.removeChannelMapping = jest.fn().mockResolvedValue({ success: true });

        await command.execute(interaction);

        expect(mockEmbed.setDescription).toHaveBeenCalledWith('Channel mapping removed.');
    });

    it('shows reason when remove fails', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockReturnValue('mychan');
        channelmappingService.removeChannelMapping = jest.fn().mockResolvedValue({ success: false, reason: 'Not found.' });

        await command.execute(interaction);

        expect(mockEmbed.setDescription).toHaveBeenCalledWith('Not found.');
    });
});
