jest.mock('discord.js', () => require('../../helpers/discordMock'));

jest.mock('../../../database/management/services/userService');
jest.mock('../../../utils/factory/EmbedBuilderFactory');

const userService         = require('../../../database/management/services/userService');
const embedBuilderFactory = require('../../../utils/factory/EmbedBuilderFactory');
const { makeInteraction, makeEmbed } = require('../../helpers/commandHelpers');
const i18n    = require('../../../utils/services/I18nService');
const command = require('../../../commands/settings/autoDecrypt');

let mockEmbed;

beforeEach(() => {
    jest.clearAllMocks();
    mockEmbed = makeEmbed();
    embedBuilderFactory.create = jest.fn().mockReturnValue(mockEmbed);
    userService.setAutoDecrypt = jest.fn().mockResolvedValue(undefined);
});

describe('settings autoDecrypt', () => {
    it('enables auto-decrypt', async () => {
        const interaction = makeInteraction();
        interaction.options.getBoolean = jest.fn().mockReturnValue(true);

        await command.execute(interaction);

        expect(interaction.deferReply).toHaveBeenCalledWith({ flags: 64 });
        expect(userService.setAutoDecrypt).toHaveBeenCalledWith('user-123', true);
        expect(mockEmbed.setTitle).toHaveBeenCalledWith(i18n.t('settings.autoDecrypt.title'));
        expect(mockEmbed.setDescription).toHaveBeenCalledWith(i18n.t('settings.autoDecrypt.description', { status: i18n.t('common.enabled') }));
    });

    it('disables auto-decrypt', async () => {
        const interaction = makeInteraction();
        interaction.options.getBoolean = jest.fn().mockReturnValue(false);

        await command.execute(interaction);

        expect(userService.setAutoDecrypt).toHaveBeenCalledWith('user-123', false);
        expect(mockEmbed.setDescription).toHaveBeenCalledWith(i18n.t('settings.autoDecrypt.description', { status: i18n.t('common.disabled') }));
    });
});
