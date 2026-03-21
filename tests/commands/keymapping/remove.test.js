jest.mock('discord.js', () => require('../../helpers/discordMock'));

jest.mock('../../../database/management/services/keymappingService');
jest.mock('../../../utils/factory/EmbedBuilderFactory');

const keymappingService   = require('../../../database/management/services/keymappingService');
const embedBuilderFactory = require('../../../utils/factory/EmbedBuilderFactory');
const { makeInteraction, makeEmbed } = require('../../helpers/commandHelpers');
const i18n    = require('../../../utils/services/I18nService');
const command = require('../../../commands/keymapping/remove');

let mockEmbed;

beforeEach(() => {
    jest.clearAllMocks();
    mockEmbed = makeEmbed();
    embedBuilderFactory.create = jest.fn().mockReturnValue(mockEmbed);
});

describe('keymapping remove', () => {
    it('removes keymapping successfully', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockReturnValue('alice');
        keymappingService.removeKeymapping = jest.fn().mockResolvedValue({ success: true });

        await command.execute(interaction);

        expect(mockEmbed.setDescription).toHaveBeenCalledWith(i18n.t('keymapping.remove.success'));
    });

    it('shows reason when remove fails', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockReturnValue('alice');
        keymappingService.removeKeymapping = jest.fn().mockResolvedValue({ success: false, reason: i18n.t('keymapping.service.notFound') });

        await command.execute(interaction);

        expect(mockEmbed.setDescription).toHaveBeenCalledWith(i18n.t('keymapping.service.notFound'));
    });
});
