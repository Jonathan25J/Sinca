jest.mock('discord.js', () => require('../../helpers/discordMock'));

jest.mock('../../../commands/settings/autoDecrypt', () => ({ data: {}, execute: jest.fn().mockResolvedValue(undefined) }));

const autoDecryptCommand = require('../../../commands/settings/autoDecrypt');
const { makeInteraction } = require('../../helpers/commandHelpers');
const i18n    = require('../../../utils/services/I18nService');
const command = require('../../../commands/settings/settings');

beforeEach(() => jest.clearAllMocks());

describe('settings dispatcher', () => {
    it('dispatches auto-decrypt subcommand', async () => {
        const interaction = makeInteraction();
        interaction.options.getSubcommand = jest.fn().mockReturnValue('auto-decrypt');

        await command.execute(interaction);

        expect(autoDecryptCommand.execute).toHaveBeenCalledWith(interaction);
    });

    it('replies with unknown subcommand for unknown sub', async () => {
        const interaction = makeInteraction();
        interaction.options.getSubcommand = jest.fn().mockReturnValue('unknown');

        await command.execute(interaction);

        expect(interaction.reply).toHaveBeenCalledWith(expect.objectContaining({ content: i18n.t('common.unknownSubcommand') }));
    });
});
