jest.mock('discord.js', () => require('../../helpers/discordMock'));

jest.mock('../../../database/management/services/keypairService');
jest.mock('../../../utils/factory/EmbedBuilderFactory');
jest.mock('../../../utils/helpers/CommandValidationHelper');

const keypairService           = require('../../../database/management/services/keypairService');
const embedBuilderFactory      = require('../../../utils/factory/EmbedBuilderFactory');
const commandValidationHelper  = require('../../../utils/helpers/CommandValidationHelper');
const { makeInteraction, makeEmbed } = require('../../helpers/commandHelpers');
const i18n    = require('../../../utils/services/I18nService');
const command = require('../../../commands/keypair/edit');

let mockEmbed;

beforeEach(() => {
    jest.clearAllMocks();
    mockEmbed = makeEmbed();
    embedBuilderFactory.create = jest.fn().mockReturnValue(mockEmbed);
    commandValidationHelper.validateNameOrId = jest.fn().mockResolvedValue(true);
});

describe('keypair edit', () => {
    it('renames keypair successfully', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockImplementation((key) => {
            if (key === 'new_name') return 'newname';
            if (key === 'name') return 'oldname';
            return null;
        });
        keypairService.renameKeypair = jest.fn().mockResolvedValue({ success: true });

        await command.execute(interaction);

        expect(interaction.deferReply).toHaveBeenCalledWith({ flags: 64 });
        expect(mockEmbed.setTitle).toHaveBeenCalledWith(i18n.t('keypair.edit.title'));
    });

    it('shows reason when rename fails', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockImplementation((key) => {
            if (key === 'new_name') return 'newname';
            if (key === 'name') return 'oldname';
            return null;
        });
        keypairService.renameKeypair = jest.fn().mockResolvedValue({ success: false, reason: i18n.t('keypair.service.notFound') });

        await command.execute(interaction);

        expect(mockEmbed.setDescription).toHaveBeenCalledWith(i18n.t('keypair.service.notFound'));
    });

    it('returns early when validateNameOrId fails', async () => {
        const interaction = makeInteraction();
        interaction.options.getString.mockImplementation((key) => key === 'new_name' ? 'newname' : null);
        commandValidationHelper.validateNameOrId = jest.fn().mockResolvedValue(false);

        await command.execute(interaction);

        expect(keypairService.renameKeypair).not.toHaveBeenCalled();
    });
});
