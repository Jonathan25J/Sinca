jest.mock('discord.js', () => require('../../helpers/discordMock'));

jest.mock('../../../database/management/services/channelmappingService');
jest.mock('../../../utils/factory/EmbedBuilderFactory');

const channelmappingService = require('../../../database/management/services/channelmappingService');
const embedBuilderFactory   = require('../../../utils/factory/EmbedBuilderFactory');
const { makeInteraction, makeEmbed } = require('../../helpers/commandHelpers');
const i18n    = require('../../../utils/services/I18nService');
const command = require('../../../commands/channelmapping/remove');

let mockEmbed;

beforeEach(() => {
    jest.clearAllMocks();
    mockEmbed = makeEmbed();
    embedBuilderFactory.create = jest.fn().mockReturnValue(mockEmbed);
});

describe('channelmapping remove', () => {
    it('removes channel mapping successfully', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockReturnValue('mychan');
        channelmappingService.removeChannelMapping = jest.fn().mockResolvedValue({ success: true });

        await command.execute(interaction);

        expect(mockEmbed.setDescription).toHaveBeenCalledWith(i18n.t('channelmapping.remove.success'));
    });

    it('shows reason when remove fails', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockReturnValue('mychan');
        channelmappingService.removeChannelMapping = jest.fn().mockResolvedValue({ success: false, reason: i18n.t('common.errors.channelmappingNotFoundByName', { name: 'mychan' }) });

        await command.execute(interaction);

        expect(mockEmbed.setDescription).toHaveBeenCalledWith(i18n.t('common.errors.channelmappingNotFoundByName', { name: 'mychan' }));
    });
});
