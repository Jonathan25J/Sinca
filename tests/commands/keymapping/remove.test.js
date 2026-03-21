jest.mock('discord.js', () => require('../../helpers/discordMock'));

jest.mock('../../../database/management/services/keymappingService');
jest.mock('../../../utils/factory/EmbedBuilderFactory');

const keymappingService   = require('../../../database/management/services/keymappingService');
const embedBuilderFactory = require('../../../utils/factory/EmbedBuilderFactory');
const { makeInteraction, makeEmbed } = require('../../helpers/commandHelpers');
const command = require('../../../commands/keymapping/remove');

let mockEmbed;

beforeEach(() => {
    jest.clearAllMocks();
    mockEmbed = makeEmbed();
    embedBuilderFactory.create = jest.fn().mockReturnValue(mockEmbed);
});

describe('keymapping remove', () => {
    it('exports data and execute', () => {
        expect(command.data).toBeDefined();
        expect(typeof command.execute).toBe('function');
    });

    it('removes keymapping successfully', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockReturnValue('alice');
        keymappingService.removeKeymapping = jest.fn().mockResolvedValue({ success: true });

        await command.execute(interaction);

        expect(mockEmbed.setDescription).toHaveBeenCalledWith('Keymapping removed.');
    });

    it('shows reason when remove fails', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockReturnValue('alice');
        keymappingService.removeKeymapping = jest.fn().mockResolvedValue({ success: false, reason: 'Not found.' });

        await command.execute(interaction);

        expect(mockEmbed.setDescription).toHaveBeenCalledWith('Not found.');
    });
});
