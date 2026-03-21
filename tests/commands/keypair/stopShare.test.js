jest.mock('discord.js', () => require('../../helpers/discordMock'));

jest.mock('../../../database/management/services/keypairService');
jest.mock('../../../utils/factory/EmbedBuilderFactory');
jest.mock('../../../utils/helpers/CommandValidationHelper');

const keypairService           = require('../../../database/management/services/keypairService');
const embedBuilderFactory      = require('../../../utils/factory/EmbedBuilderFactory');
const commandValidationHelper  = require('../../../utils/helpers/CommandValidationHelper');
const { makeInteraction, makeEmbed } = require('../../helpers/commandHelpers');
const i18n    = require('../../../utils/services/I18nService');
const command = require('../../../commands/keypair/stopShare');

let mockEmbed;

beforeEach(() => {
    jest.clearAllMocks();
    mockEmbed = makeEmbed();
    embedBuilderFactory.create = jest.fn().mockReturnValue(mockEmbed);
    commandValidationHelper.validateNameOrId = jest.fn().mockResolvedValue(true);
});

describe('keypair stopShare', () => {
    it('stops sharing successfully', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockImplementation((key) => key === 'name' ? 'mykey' : null);
        keypairService.stopShareKeypair = jest.fn().mockResolvedValue({ success: true });

        await command.execute(interaction);

        expect(interaction.deferReply).toHaveBeenCalledWith({ flags: 64 });
        expect(mockEmbed.setDescription).toHaveBeenCalledWith(i18n.t('keypair.stopShare.success'));
    });

    it('shows reason when stop-share fails', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockImplementation((key) => key === 'name' ? 'mykey' : null);
        keypairService.stopShareKeypair = jest.fn().mockResolvedValue({ success: false, reason: i18n.t('keypair.service.notFound') });

        await command.execute(interaction);

        expect(mockEmbed.setDescription).toHaveBeenCalledWith(i18n.t('keypair.service.notFound'));
    });

    it('returns early when validateNameOrId fails', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockReturnValue(null);
        commandValidationHelper.validateNameOrId = jest.fn().mockResolvedValue(false);

        await command.execute(interaction);

        expect(keypairService.stopShareKeypair).not.toHaveBeenCalled();
    });
});
