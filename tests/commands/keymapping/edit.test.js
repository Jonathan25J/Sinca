jest.mock('discord.js', () => require('../../helpers/discordMock'));

jest.mock('../../../database/management/services/keymappingService');
jest.mock('../../../utils/factory/EmbedBuilderFactory');

const keymappingService   = require('../../../database/management/services/keymappingService');
const embedBuilderFactory = require('../../../utils/factory/EmbedBuilderFactory');
const { makeInteraction, makeEmbed } = require('../../helpers/commandHelpers');
const i18n    = require('../../../utils/services/I18nService');
const command = require('../../../commands/keymapping/edit');

let mockEmbed;

beforeEach(() => {
    jest.clearAllMocks();
    mockEmbed = makeEmbed();
    embedBuilderFactory.create = jest.fn().mockReturnValue(mockEmbed);
});

describe('keymapping edit', () => {
    it('renames keymapping successfully', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockImplementation((key) => {
            if (key === 'name')     return 'alice';
            if (key === 'new_name') return 'alice2';
            return null;
        });
        keymappingService.renameKeymapping = jest.fn().mockResolvedValue({ success: true });

        await command.execute(interaction);

        expect(mockEmbed.setTitle).toHaveBeenCalledWith(i18n.t('keymapping.edit.title'));
    });

    it('shows reason when rename fails', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockImplementation((key) => {
            if (key === 'name')     return 'alice';
            if (key === 'new_name') return 'alice2';
            return null;
        });
        keymappingService.renameKeymapping = jest.fn().mockResolvedValue({ success: false, reason: i18n.t('keymapping.service.notFound') });

        await command.execute(interaction);

        expect(mockEmbed.setDescription).toHaveBeenCalledWith(i18n.t('keymapping.service.notFound'));
    });
});
