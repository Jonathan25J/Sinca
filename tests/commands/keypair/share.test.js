jest.mock('discord.js', () => require('../../helpers/discordMock'));

jest.mock('../../../database/management/services/keypairService');
jest.mock('../../../utils/factory/EmbedBuilderFactory');
jest.mock('../../../utils/helpers/CommandValidationHelper');

const keypairService           = require('../../../database/management/services/keypairService');
const embedBuilderFactory      = require('../../../utils/factory/EmbedBuilderFactory');
const commandValidationHelper  = require('../../../utils/helpers/CommandValidationHelper');
const { makeInteraction, makeEmbed } = require('../../helpers/commandHelpers');
const i18n    = require('../../../utils/services/I18nService');
const command = require('../../../commands/keypair/share');

let mockEmbed;

beforeEach(() => {
    jest.clearAllMocks();
    mockEmbed = makeEmbed();
    embedBuilderFactory.create = jest.fn().mockReturnValue(mockEmbed);
    commandValidationHelper.validateNameOrId = jest.fn().mockResolvedValue(true);
});

describe('keypair share', () => {
    it('shares keypair successfully', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockImplementation((key) => {
            if (key === 'name')     return 'mykey';
            if (key === 'password') return 'secret';
            return null;
        });
        keypairService.shareKeypair = jest.fn().mockResolvedValue({ success: true, id: 'uuid-123' });

        await command.execute(interaction);

        expect(interaction.deferReply).toHaveBeenCalledWith({ flags: 64 });
        expect(mockEmbed.setTitle).toHaveBeenCalledWith(i18n.t('keypair.share.title'));
    });

    it('shows failure reason', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockImplementation((key) => {
            if (key === 'name')     return 'mykey';
            if (key === 'password') return 'secret';
            return null;
        });
        keypairService.shareKeypair = jest.fn().mockResolvedValue({ success: false, reason: i18n.t('keypair.service.notFound') });

        await command.execute(interaction);

        expect(mockEmbed.setDescription).toHaveBeenCalledWith(i18n.t('keypair.service.notFound'));
    });

    it('shows error when attempting to share the daily keypair', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockImplementation((key) => {
            if (key === 'name')     return 'daily';
            if (key === 'password') return 'secret';
            return null;
        });
        keypairService.shareKeypair = jest.fn().mockResolvedValue({ success: false, reason: i18n.t('keypair.service.dailyCannotBe', { action: 'shared' }) });

        await command.execute(interaction);

        expect(mockEmbed.setDescription).toHaveBeenCalledWith(i18n.t('keypair.service.dailyCannotBe', { action: 'shared' }));
    });

    it('returns early when validateNameOrId fails', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockReturnValue(null);
        commandValidationHelper.validateNameOrId = jest.fn().mockResolvedValue(false);

        await command.execute(interaction);

        expect(keypairService.shareKeypair).not.toHaveBeenCalled();
    });
});
